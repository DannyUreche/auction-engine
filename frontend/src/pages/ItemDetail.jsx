import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import {
  api,
  checkImage,
  dutchPrice,
  deleteItemImage,
  formatDate,
  formatPrice,
  IMAGE_TYPES,
  MAX_IMAGES,
  parseDate,
  timeAgo,
  setMainItemImage,
  uploadItemImage,
} from '../api.js'
import { useAuth } from '../auth.jsx'
import { attributeText, findCategory, locateSubcategory, useAttributes, useCategories, useCategoryTree } from '../categories.js'
import { useNow } from '../components/Countdown.jsx'
import { useWallet } from '../wallet.js'
import EditItemForm from '../components/EditItemForm.jsx'
import ItemImage, { photoSrcSet } from '../components/ItemImage.jsx'
import PhotoViewer from '../components/PhotoViewer.jsx'
import { ItemReviews } from '../components/Reviews.jsx'
import ChatBox from '../components/ChatBox.jsx'
import OrderPanel from '../components/OrderPanel.jsx'
import Questions from '../components/Questions.jsx'
import LiveRoom from '../components/LiveRoom.jsx'
import { BuyerOffer, SellerOffers } from '../components/Offers.jsx'
import PriceEstimate from '../components/PriceEstimate.jsx'
import PricePrediction from '../components/PricePrediction.jsx'
import { deliveryLabel } from '../components/LocationFields.jsx'
import BidChainBadge from '../components/BidChainBadge.jsx'
import { saveReceipt } from '../bidChain.js'
import { Icon } from '../components/icons.jsx'
import { launchConfetti } from '../confetti.js'
import { disintegrate } from '../disintegrate.js'
import { Alert, Badge, Button, Card, Input, Loading } from '../components/ui.jsx'
import { isItemChange, LiveBadge, useLiveConnection } from '../events.jsx'
import { WatchButton } from '../watchlist.jsx'
import ActionButtons from '../components/ActionButtons.jsx'
import { BidList, BottomSheet, Fold, MoreItems, MoreMenu, PriceBlock, SellerRow, TitleTags, titleFacts, usePresence } from '../components/ListingParts.jsx'
import { useT } from '../i18n.jsx'
import CampaignEnroll from '../components/CampaignEnroll.jsx'
import { BidChip } from '../components/LiveBidPulse.jsx'
import { themeOf, useDeals } from '../campaigns.js'
import { burstFrom } from '../confetti.js'
import { magnetic, shake } from '../motion.js'
import { pollWhileVisible } from '../pollVisible.js'

export default function ItemDetail() {
  const t = useT()
  const { id } = useParams()
  const { user } = useAuth()
  const categories = useCategories()
  const tree = useCategoryTree()
  // Mesaj venit de pe pagina "Vinde un obiect" (ex: imaginea nu s-a putut incarca)
  const location = useLocation()
  const warning = location.state?.warning
  // Coming from a card: show its data at once (the photo morphs into place), the full data loads right after
  const [item, setItem] = useState(() => {
    const preview = location.state?.preview
    return preview && String(preview.id) === String(id) ? preview : null
  })
  // hooks run on every render, also while the item loads: the characteristics of its group / subcategory
  const itemPlace = locateSubcategory(tree, item?.subcategoryId)
  const definitions = useAttributes((itemPlace?.leaf ?? itemPlace?.group)?.slug)
  const [bids, setBids] = useState([])
  const [error, setError] = useState('')
  const presence = usePresence(Number(id))
  // the open sheet: 'details' (mai multe), 'bid', 'buy' or 'offer' ("Ofertele mele" opens my private offer here)
  const [sheet, setSheet] = useState(() => (location.state?.sheet === 'offer' ? 'offer' : null))
  const closeSheet = useCallback(() => setSheet(null), [])

  const load = useCallback(async () => {
    try {
      const [itemData, bidData] = await Promise.all([api(`/items/${id}`), api(`/bids/${id}`)])
      setItem(itemData)
      setBids(bidData)
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }, [id])

  // Notificare scurta cand altcineva liciteaza sau licitatia se inchide
  const [notice, setNotice] = useState(null)
  const [editing, setEditing] = useState(false)

  // Ai castigat obiectul: confetti (o singura data pe sesiune pentru fiecare obiect)
  const wonByMe = item && !item.active && item.winner && item.winner.id === user?.id
  useEffect(() => {
    if (!wonByMe) return
    const key = `confetti-${item.id}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
    launchConfetti()
  }, [wonByMe, item?.id])
  useEffect(() => {
    if (!notice) return
    const timeoutId = setTimeout(() => setNotice(null), 5000)
    return () => clearTimeout(timeoutId)
  }, [notice])

  // Anti-sniping: daca finalul s-a mutat mai tarziu, anuntam prelungirea
  const previousEnd = useRef(null)
  const [extendedAt, setExtendedAt] = useState(null)
  const [lastBid, setLastBid] = useState(null)
  const [priceBefore, setPriceBefore] = useState(null)
  useEffect(() => {
    if (!item) return
    if (previousEnd.current && item.active && parseDate(item.endTime) > parseDate(previousEnd.current)) {
      setNotice('Oferta de ultim moment: licitatia a fost prelungita cu 2 minute!')
      setExtendedAt(Date.now())
    }
    previousEnd.current = item.endTime
  }, [item])

  // Actualizari instant: serverul ne anunta cand se schimba ceva la acest obiect
  const live = useLiveConnection((event) => {
    // comments, typing and read receipts don't change the item (and rtc/stream carry a show id)
    if (event.itemId !== Number(id) || !isItemChange(event)) return
    if (event.type === 'deleted') {
      setItem(null)
      setError('Acest obiect a fost sters de un administrator.')
      return
    }
    load()
    if (event.type === 'bid') {
      setPriceBefore(item?.currentPrice ?? null)
      setLastBid({ amount: event.amount, username: event.username, at: Date.now() })
    }
    if (event.type === 'bid' && event.username !== user?.username) {
      setNotice(`Oferta noua: ${formatPrice(event.amount)} de la ${event.username}`)
    }
    if (event.type === 'closed') {
      // Poza "se dezintegreaza" si apoi reapare: semn vizual ca licitatia s-a terminat
      disintegrate(document.querySelector('[data-main-image]'))
      setNotice(event.username ? `Licitatia s-a incheiat! Castigator: ${event.username}` : 'Licitatia s-a incheiat.')
    }
  })

  // Incarcare initiala + reimprospatare de siguranta: every 30 s while the live connection is down, every 5 minutes
  // while it is up (its events reload the page on every change), and once when it comes back (events missed in
  // between). Only while someone looks at the page (pollVisible.js).
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => pollWhileVisible(load, live ? 300000 : 30000), [load, live])
  const liveLostAt = useRef(0)
  const wasLive = useRef(false)
  useEffect(() => {
    if (!live && wasLive.current) liveLostAt.current = Date.now()
    if (live && liveLostAt.current) {
      liveLostAt.current = 0
      load()
    }
    wasLive.current = live
  }, [live, load])

  if (error && !item) {
    return (
      <div className="space-y-4">
        <Alert>{error}</Alert>
        <Link to="/" className="text-sm font-semibold text-indigo-600">
          ← Inapoi la licitatii
        </Link>
      </div>
    )
  }
  if (!item) return <Loading />

  const isSeller = item.seller?.id === user?.id
  const category = findCategory(categories, item.category)
  const place = locateSubcategory(tree, item.subcategoryId)
  const leadingBid = bids[0]
  const { kicker, tags } = titleFacts(item, category.label, place)
  const dutch = item.auctionType === 'DUTCH'
  const party = !item.active && item.winner && user && (user.id === item.seller?.id || user.id === item.winner.id)
  // "mai multe": the full description and every detail of the listing
  const table = [
    ['Categorie', `${category.label}${place ? ` › ${(place.leaf ?? place.group).name}` : ''}`],
    ...definitions.filter((d) => item.attributes?.[d.key]).map((d) => [d.label, attributeText(d, item.attributes[d.key])]),
    ['Livrare', `${item.county ? `jud. ${item.county} · ` : ''}${deliveryLabel(item.delivery)}`],
    ['Pret de pornire', formatPrice(item.startPrice)],
    item.buyNowPrice && ['Cumpara acum', formatPrice(item.buyNowPrice)],
    ['Pret curent', formatPrice(item.currentPrice)],
    ['Oferte', String(bids.length)],
    [item.active ? 'Se termina' : 'S-a terminat', formatDate(item.endTime)],
    item.createdAt && ['Incarcat', formatDate(item.createdAt)],
    ['Vanzator', item.seller?.username],
  ].filter((row) => row && row[1])
  // the bottom bar: a private offer (only a classic auction without bids can be negotiated; once it has bids the
  // button is gone, owner 2026-12-12), bid, buy now (or the Dutch price)
  // a private offer stays possible while nobody but me bid (above the current price then; the server checks it)
  const canOffer = item.active && !dutch && !bids.some((bid) => !user || bid.bidder?.id !== user.id)
  const canBuy = item.active && item.started && (dutch || item.buyNowAvailable)

  return (
    // the owner's layout (2026-12-12): narrower than the page, with room around it
    <div className="mx-auto max-w-md space-y-7 px-3 pb-40 sm:px-0 sm:pb-0">
      {notice && (
        <div className="fixed inset-x-0 top-20 z-20 flex justify-center px-4">
          <div className="stay-dark flex animate-bounce items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-lg">
            <Icon name="bell" size={20} /> {notice}
          </div>
        </div>
      )}
      {warning && <Alert>{warning}</Alert>}

      {isSeller ? (
        <Gallery item={item} editable={item.active} canDelete={item.active && bids.length === 0} onChange={setItem} />
      ) : (
        <div className="relative">
          <PhotoStrip item={item} />
          <div className="absolute top-3 right-3">
            <MoreMenu item={item} user={user} chatTo={`/demo/chat-plata?ecran=mesaje&item=${item.id}`} />
          </div>
          <div className="absolute right-3 bottom-3">
            <WatchButton item={item} />
          </div>
        </div>
      )}

      {editing ? (
        <EditItemForm
          item={item}
          onSaved={(updated) => {
            setItem(updated)
            setEditing(false)
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {kicker && <p className="mb-1 truncate text-xs font-semibold tracking-wide text-indigo-700 uppercase">{kicker}</p>}
              <h1 style={{ viewTransitionName: 'vt-title' }} className="text-[17px] leading-snug font-bold break-words text-slate-900">
                {item.name}
              </h1>
            </div>
            {item.active && <LiveBadge connected={live} />}
          </div>
          <TitleTags tags={tags} />
          <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            {presence.watchers > 0 && (
              <span className="flex items-center gap-1">
                <Icon name="heart" size={14} mono />
                {`${presence.watchers} urmaresc`}
              </span>
            )}
            {item.createdAt && <span>{`Incarcat ${timeAgo(item.createdAt, Date.now())}`}</span>}
            {item.liveShowId && (
              <Link to={`/live/${item.liveShowId}`} className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-0.5 font-bold text-white hover:bg-red-500">
                <span className="h-1.5 w-1.5 rounded-full bg-white" /> Licitatie live · lotul {item.showPosition + 1}
              </Link>
            )}
          </p>
          {isSeller && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Badge tone="indigo">{t('Obiectul tau')}</Badge>
              {/* editing is allowed only until the first bid */}
              {item.active && bids.length === 0 && (
                <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:text-indigo-600">
                  <Icon name="pencil" size={16} /> Editeaza
                </button>
              )}
            </div>
          )}
          <div className="relative mt-5">
            <BidChip bid={lastBid} previous={priceBefore} />
            {extendedAt && (
              <span
                key={extendedAt}
                className="stay-dark pointer-events-none absolute -top-4 right-0 z-10 animate-extend rounded-full bg-amber-500 px-3 py-1 text-xs font-black whitespace-nowrap text-slate-950 shadow-lg"
              >
                +2 min · prelungita
              </span>
            )}
            <PriceBlock
              item={item}
              price={Number(item.currentPrice)}
              bids={bids}
              label={!item.active ? 'Pret final' : dutch ? 'Pret curent (scade)' : leadingBid ? 'Oferta curenta' : 'Pret de pornire'}
              value={item.active && item.started && dutch ? <LiveDutchPrice item={item} /> : null}
            />
            {leadingBid && (
              <p className="mt-1 text-xs text-slate-500">
                conduce {leadingBid.bidder?.username}
                {leadingBid.bidder?.id === user?.id && ' (tu)'}
              </p>
            )}
          </div>
        </div>
      )}

      <section className="rounded-2xl bg-white/80 p-5 ring-1 ring-slate-200">
        <h2 className="text-[15px] font-medium text-slate-900">Descriere</h2>
        <p className="mt-1.5 truncate text-sm text-slate-700">{item.description || 'Fara descriere.'}</p>
        <button onClick={() => setSheet('details')} className="mt-1.5 text-sm font-medium text-emerald-700 hover:underline">
          mai multe
        </button>
      </section>

      {/* after the sale: the order, the contact, the chat and the reviews for the buyer and the seller */}
      {!item.active && item.winner && user && (party || user.admin) && <OrderPanel item={item} user={user} />}
      {party && (
        <Card>
          <ContactInfo itemId={item.id} />
          <div className="mt-4">
            <ChatBox item={item} user={user} />
          </div>
        </Card>
      )}
      {!item.active && item.winner && (
        <Card>
          <ItemReviews item={item} user={user} />
        </Card>
      )}

      {isSeller && <SellerOffers item={item} onSold={load} />}
      {isSeller && <CampaignEnroll item={item} onChange={load} />}

      {/* for whoever is interested: folded until opened, the estimate first */}
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white/80 ring-1 ring-slate-200">
        <Fold title="Cat valoreaza?">
          <div className="space-y-4">
            <PriceEstimate item={item} />
            <PricePrediction item={item} />
          </div>
        </Fold>
        <Fold title="Oferte si evolutia pretului" hint={`${bids.length}`}>
          <BidList item={item} bids={bids} user={user}>
            <BidChainBadge itemId={item.id} bids={bids} userId={user?.id} />
          </BidList>
        </Fold>
        <Fold title="Intrebari publice">
          <Questions item={item} user={user} />
        </Fold>
        {item.active && (
          <Fold title="Camera live">
            <LiveRoom item={item} user={user} viewers={presence.viewers || null} />
          </Fold>
        )}
      </div>

      <SellerRow
        item={item}
        askTo={isSeller ? null : `/demo/chat-plata?ecran=mesaje&item=${item.id}`}
      />

      <MoreItems item={item} />

      {sheet === 'details' && (
        <BottomSheet title="Descriere si detalii" onClose={closeSheet}>
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-slate-700">{item.description || 'Fara descriere.'}</p>
          <dl className="mt-6 divide-y divide-slate-100 border-t border-slate-100">
            {table.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-6 py-3 text-[15px]">
                <dt className="shrink-0 text-slate-500">{label}</dt>
                <dd className="text-right font-semibold text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>
        </BottomSheet>
      )}
      {(sheet === 'bid' || sheet === 'buy') && (
        <BottomSheet title={sheet === 'buy' ? 'Cumpara' : 'Liciteaza'} onClose={closeSheet}>
          <BidPanel item={item} user={user} isSeller={isSeller} leadingBid={leadingBid} onBid={load} mode={sheet} />
        </BottomSheet>
      )}
      {sheet === 'offer' && (
        <BottomSheet title="Fa o oferta" onClose={closeSheet}>
          <BuyerOffer item={item} onSold={load} hasBids={bids.length > 0} inline onDone={closeSheet} />
        </BottomSheet>
      )}

      {/* always at the bottom while scrolling */}
      {item.active && !isSeller && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 transform-gpu border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-4px_16px_rgb(15_23_42/0.06)] sm:static sm:transform-none sm:rounded-2xl sm:border sm:shadow-none">
          <div className="mx-auto max-w-md">
            <ActionButtons
              offer={canOffer && (user ? { label: 'Fa o oferta', onClick: () => setSheet('offer') } : { label: 'Fa o oferta', to: '/login' })}
              bid={!dutch && { label: 'Liciteaza', onClick: () => setSheet('bid') }}
              buy={canBuy && { label: 'Cumpara', onClick: () => setSheet('buy') }}
            />
          </div>
        </div>
      )}
    </div>
  )
}

// The photos side by side: swipe on phones, arrows from sm up; the first one is the morph target of the card
function PhotoStrip({ item }) {
  const urls = item.imageUrls ?? []
  const strip = useRef(null)
  const [index, setIndex] = useState(0)
  const [viewer, setViewer] = useState(null) // the photo opened big, or null
  if (urls.length === 0)
    return (
      <div className="aspect-[4/3] overflow-hidden rounded-3xl bg-slate-100">
        <ItemImage item={item} full className="h-full w-full object-cover" />
      </div>
    )
  const go = (step) => {
    const box = strip.current
    box?.scrollTo({ left: ((index + step + urls.length) % urls.length) * box.clientWidth, behavior: 'smooth' })
  }
  return (
    <div className="relative">
      <div
        ref={strip}
        onScroll={(event) => setIndex(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}
        className="flex aspect-[4/3] snap-x snap-mandatory overflow-x-auto rounded-3xl bg-slate-100 [scrollbar-width:none]"
      >
        {urls.map((url, position) => (
          <img
            key={url}
            {...(position === 0 ? { 'data-main-image': true, style: { viewTransitionName: 'vt-photo' } } : {})}
            src={url}
            srcSet={photoSrcSet(url)}
            sizes="(min-width: 448px) 448px, 100vw"
            alt={position === 0 ? item.name : `${item.name} - poza ${position + 1}`}
            loading={position === 0 ? 'eager' : 'lazy'}
            onClick={() => setViewer(position)}
            className="h-full w-full shrink-0 snap-center cursor-zoom-in object-cover"
          />
        ))}
      </div>
      {/* a tap on a photo opens it big; the button is for keyboards and screen readers */}
      <button
        type="button"
        onClick={() => setViewer(index)}
        aria-label="Vezi pozele mari"
        className="absolute bottom-3 left-3 grid h-9 w-9 place-items-center rounded-full bg-black/45 text-white ring-1 ring-white/25 backdrop-blur-sm hover:bg-black/60"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        </svg>
      </button>
      {viewer != null && <PhotoViewer urls={urls} name={item.name} start={viewer} onClose={() => setViewer(null)} />}
      {urls.length > 1 && (
        <>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5" aria-hidden="true">
            {urls.map((url, position) => (
              <span key={url} className={`h-1.5 rounded-full bg-white shadow transition-all ${position === index ? 'w-4' : 'w-1.5 opacity-70'}`} />
            ))}
          </div>
          <div className="hidden sm:block">
            <ArrowButton label="Poza anterioara" className="left-3" onClick={() => go(-1)}>
              ‹
            </ArrowButton>
            <ArrowButton label="Poza urmatoare" className="right-3" onClick={() => go(1)}>
              ›
            </ArrowButton>
          </div>
        </>
      )}
    </div>
  )
}

// Galeria de poze: poza mare, sageti si miniaturi.
// Vanzatorul poate adauga poze (maxim MAX_IMAGES), sterge poza afisata sau o poate face poza principala.
// editable: the seller may add photos and pick the main one (while the auction runs); canDelete: also remove
// them (only before the first bid - the server refuses later)
function Gallery({ item, editable, canDelete, onChange }) {
  const urls = item.imageUrls ?? []
  const inputRef = useRef(null)
  const [selected, setSelected] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Dupa stergerea unei poze, pozitia aleasa poate iesi din lista
  const current = Math.min(selected, Math.max(urls.length - 1, 0))

  async function run(action) {
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  function addFiles(fileList) {
    const files = [...(fileList ?? [])]
    if (files.length === 0) return
    const problem = files.map(checkImage).find(Boolean)
    if (problem) {
      setError(problem)
      return
    }
    const room = MAX_IMAGES - urls.length
    run(async () => {
      for (const file of files.slice(0, room)) onChange(await uploadItemImage(item.id, file))
      // Aratam prima poza noua
      setSelected(urls.length)
      if (files.length > room) setError(`Un obiect poate avea maxim ${MAX_IMAGES} poze!`)
    })
  }

  function removeCurrent() {
    if (!window.confirm('Stergi aceasta poza?')) return
    const image = document.querySelector('[data-main-image]')
    run(async () => {
      try {
        // Poza se sparge in bilute in timp ce serverul o sterge
        const [updated] = await Promise.all([
          deleteItemImage(item.id, urls[current]),
          disintegrate(image, { keepHidden: true }),
        ])
        onChange(updated)
      } finally {
        if (image) image.style.visibility = ''
      }
    })
  }

  function makeCurrentMain() {
    run(async () => {
      onChange(await setMainItemImage(item.id, urls[current]))
      setSelected(0)
    })
  }

  // Cumparatorii nu vad nimic daca obiectul nu are poze
  if (urls.length === 0 && !editable) return null

  const go = (step) => setSelected((current + step + urls.length) % urls.length)

  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        {urls.length > 0 ? (
          <img
            data-main-image
            src={urls[current]}
            srcSet={photoSrcSet(urls[current])}
            sizes="(min-width: 1024px) 728px, 100vw"
            alt={item.name}
            style={{ viewTransitionName: 'vt-photo' }}
            className="aspect-[16/10] w-full bg-slate-100 object-contain"
          />
        ) : (
          <ItemImage item={item} full className="aspect-[16/10] w-full" />
        )}

        {urls.length > 1 && (
          <>
            <ArrowButton label="Poza anterioara" className="left-3" onClick={() => go(-1)}>
              ‹
            </ArrowButton>
            <ArrowButton label="Poza urmatoare" className="right-3" onClick={() => go(1)}>
              ›
            </ArrowButton>
            <span className="stay-dark absolute top-4 left-4 rounded-full bg-slate-900/70 px-2.5 py-0.5 text-xs font-semibold text-white">
              {current + 1} / {urls.length}
            </span>
          </>
        )}

        {editable && (
          <>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={IMAGE_TYPES.join(',')}
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files)
                e.target.value = ''
              }}
            />
            {urls.length < MAX_IMAGES && (
              <Button
                variant="secondary"
                loading={busy}
                onClick={() => inputRef.current.click()}
                className="absolute right-4 bottom-4 bg-white/90 backdrop-blur"
              >
                {urls.length === 0 ? 'Adauga poze' : `Adauga poze (${urls.length}/${MAX_IMAGES})`}
              </Button>
            )}
          </>
        )}
      </div>

      {urls.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {urls.map((url, index) => (
            <button
              key={url}
              type="button"
              onClick={() => setSelected(index)}
              aria-label={`Poza ${index + 1}`}
              className={`shrink-0 overflow-hidden rounded-lg ring-2 transition ${
                index === current ? 'ring-indigo-500' : 'opacity-70 ring-transparent hover:opacity-100'
              }`}
            >
              <img src={`${url}?size=thumb`} alt="" loading="lazy" className="h-16 w-20 object-cover" />
            </button>
          ))}
        </div>
      )}

      {editable && urls.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {current === 0 ? (
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <Icon name="star" size={16} /> Poza principala (apare pe card)
            </span>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={makeCurrentMain}
              className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 hover:text-indigo-500 disabled:opacity-50"
            >
              <Icon name="star" size={16} /> Fa-o poza principala
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              disabled={busy}
              onClick={removeCurrent}
              className="font-semibold text-red-600 hover:text-red-500 disabled:opacity-50"
            >
              Sterge poza
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </div>
  )
}

function ArrowButton({ label, className, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`absolute top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 pb-0.5 text-2xl font-bold text-slate-700 shadow-sm backdrop-blur transition hover:bg-white ${className}`}
    >
      {children}
    </button>
  )
}

// mode 'bid' leaves out buy now, 'buy' shows only buy now (the bottom buttons of the item page open one each)
export function BidPanel({ item, user, isSeller, leadingBid, onBid, mode }) {
  const t = useT()
  const deal = useDeals().get(item.id)
  // Oferta minima vine de la server (pretul curent + pasul minim)
  const minimum = Number(item.minimumBid)
  const step = minimum - Number(item.currentPrice)
  const [amount, setAmount] = useState(String(minimum))
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [justBid, setJustBid] = useState(false)
  const amountBox = useRef(null)
  const [submitting, setSubmitting] = useState(false)
  const { wallet } = useWallet(user)

  // Daca altcineva a licitat intre timp, ridicam suma propusa la noul minim
  useEffect(() => {
    setAmount((current) => (Number(current) < minimum ? String(minimum) : current))
  }, [minimum])

  // Licitatia s-a incheiat: aratam rezultatul
  if (!item.active) {
    if (!item.winner) return <p className="text-sm text-slate-500">{t('Licitatia s-a incheiat fara nicio oferta.')}</p>
    const iWon = item.winner.id === user?.id
    return (
      <div className={`rounded-xl p-4 text-center ${iWon ? 'bg-amber-50' : 'bg-slate-50'}`}>
        <Icon name="trophy" size={44} className="mx-auto" />
        <p className="mt-2 font-semibold text-slate-900">
          {iWon ? 'Felicitari, ai castigat!' : `Castigat de ${item.winner.username}`}
        </p>
      </div>
    )
  }

  // Scheduled auction that has not opened yet
  if (!item.started) {
    return (
      <div className="space-y-2 rounded-xl bg-indigo-50/70 p-4 text-center ring-1 ring-indigo-100">
        <Icon name="timer" size={36} className="mx-auto" />
        <p className="font-semibold text-slate-900">Licitatia incepe pe {formatDate(item.startTime)}</p>
        <p className="text-sm text-slate-500">Apasa pe „Urmareste” ca sa primesti o notificare cand porneste.</p>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="space-y-3 text-center">
        <p className="text-sm text-slate-500">{t('Ai nevoie de un cont ca sa licitezi.')}</p>
        <Link
          to="/login"
          state={{ from: `/items/${item.id}` }}
          className="block rounded-lg bg-indigo-600 py-3 text-base font-semibold text-white shadow-sm hover:bg-indigo-500"
        >
          {t('Intra in cont ca sa licitezi')}
        </Link>
        <Link to="/register" className="block text-sm font-semibold text-indigo-600 hover:text-indigo-500">
          sau creeaza un cont nou
        </Link>
      </div>
    )
  }

  if (isSeller) {
    return <p className="text-sm text-slate-500">{t('Acesta este obiectul tau. Urmareste ofertele in timp real.')}</p>
  }

  if (parseDate(item.endTime) <= new Date()) {
    return <p className="text-sm text-slate-500">{t('Timpul a expirat. Licitatia se inchide in cateva secunde.')}</p>
  }

  if (item.auctionType === 'DUTCH') return <DutchPanel item={item} wallet={wallet} onBuy={onBid} />

  async function handleSubmit(event) {
    event.preventDefault()
    const button = event.nativeEvent.submitter
    setError('')
    setSuccess('')
    setSubmitting(true)
    try {
      saveReceipt(await api('/bids', { method: 'POST', body: { itemId: item.id, amount: Number(amount) } }))
      setSuccess(`Oferta de ${formatPrice(amount)} a fost plasata!`)
      // The button turns into a green check for a moment and throws a little confetti
      setJustBid(true)
      setTimeout(() => setJustBid(false), 1800)
      burstFrom(button)
      await onBid()
    } catch (err) {
      setError(err.message)
      shake(amountBox.current)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleBuyNow() {
    if (!window.confirm(`Cumperi "${item.name}" acum cu ${formatPrice(item.buyNowPrice)}? Licitatia se incheie imediat.`)) {
      return
    }
    setError('')
    setSuccess('')
    setSubmitting(true)
    try {
      saveReceipt(await api(`/items/${item.id}/buy-now`, { method: 'POST' }))
      await onBid()
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
    }
  }

  const iAmLeading = leadingBid?.bidder?.id === user?.id
  // Sume rapide: minimul, apoi cu 5 si 10 pasi peste el
  const quickAmounts = [minimum, minimum + 4 * step, minimum + 9 * step]

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {iAmLeading && <Alert tone="success">{t('Ai cea mai mare oferta in acest moment.')}</Alert>}
      <Alert tone="success">{success}</Alert>
      <Alert>{error}</Alert>

      {mode !== 'buy' && (
      <>
      <div ref={amountBox}>
        <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="amount">
          Oferta ta (RON)
        </label>
        <Input
          id="amount"
          type="number"
          step="0.01"
          min={minimum}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
        <p className="mt-1 text-xs text-slate-500">
          Oferta minima: <span className="font-semibold text-slate-700">{formatPrice(minimum)}</span> (pas de{' '}
          {formatPrice(step)})
        </p>
        {wallet && (
          <p className="mt-0.5 text-xs text-slate-500">
            Disponibil in portofel: <span className="font-semibold text-slate-700">{formatPrice(wallet.available)}</span>
          </p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {quickAmounts.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setAmount(String(value))}
            className="rounded-lg bg-slate-100 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-200"
          >
            {formatPrice(value)}
          </button>
        ))}
      </div>

      <Button
        type="submit"
        loading={submitting}
        className={`w-full py-3 text-base ${justBid ? '!bg-none !bg-emerald-600 animate-bid-done' : ''}`}
      >
        {justBid ? (
          <>
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="check-draw" />
            </svg>
            Oferta plasata
          </>
        ) : (
          'Liciteaza'
        )}
      </Button>

      <AutoBidBox item={item} minimum={minimum} onChange={onBid} />
      </>
      )}

      {mode !== 'bid' && item.buyNowAvailable && (
        <div className={mode === 'buy' ? '' : 'border-t border-slate-100 pt-4'}>
          {deal && (
            <Link
              to={`/campanii/${deal.slug}`}
              className={`mb-2 flex items-center justify-between gap-2 rounded-lg bg-gradient-to-r px-3 py-1.5 text-sm font-semibold ${themeOf(deal.theme).badge}`}
            >
              <span className="flex items-center gap-1.5">
                <Icon name={themeOf(deal.theme).icon} size={16} mono /> {deal.campaign}: -{deal.discountPercent}%
              </span>
              <span className="font-normal">
                era <s>{formatPrice(deal.originalBuyNow)}</s>
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleBuyNow}
            {...magnetic}
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 py-3 text-base font-semibold text-black shadow-sm transition hover:bg-amber-400 disabled:opacity-50"
          >
            <Icon name="bolt" size={20} mono /> Cumpara acum cu {formatPrice(item.buyNowPrice)}
          </button>
          <p className="mt-1.5 text-center text-xs text-slate-500">{t('Castigi imediat, fara sa astepti finalul.')}</p>
        </div>
      )}

      {mode !== 'buy' && (
        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
          <Icon name="timer" size={15} /> O oferta in ultimele 2 minute prelungeste licitatia cu 2 minute.
        </p>
      )}
    </form>
  )
}

// Dupa vanzare: vanzatorul vede datele castigatorului si invers, ca sa se inteleaga pentru plata si livrare
function ContactInfo({ itemId }) {
  const [contact, setContact] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api(`/items/${itemId}/contact`)
      .then(setContact)
      .catch((err) => setError(err.message))
  }, [itemId])

  if (error) {
    return (
      <div className="mt-6">
        <Alert>{error}</Alert>
      </div>
    )
  }
  if (!contact) return null

  return (
    <div className="mt-6 rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
        <Icon name="sparkles" size={20} />
        {contact.role === 'castigator' ? 'Ai vandut obiectul! Contacteaza castigatorul:' : 'Ai castigat! Contacteaza vanzatorul:'}
      </p>
      <p className="mt-2 text-sm text-emerald-900">
        <Link to={`/users/${encodeURIComponent(contact.username)}`} className="font-semibold hover:underline">
          {contact.username}
        </Link>
      </p>
      <a
        href={`mailto:${contact.email}`}
        className="mt-1 block truncate text-sm font-medium text-emerald-700 underline hover:text-emerald-600"
      >
        {contact.email}
      </a>
      <p className="mt-2 text-xs text-emerald-800/80">Stabiliti impreuna plata si livrarea. Emailul il vedeti doar voi doi.</p>
    </div>
  )
}

// Licitare automata: utilizatorul spune suma maxima, iar serverul liciteaza pentru el cu pasul minim
// de fiecare data cand altcineva il depaseste (maximul il vede doar el)
function AutoBidBox({ item, minimum, onChange }) {
  const [current, setCurrent] = useState(undefined) // undefined = se incarca, null = nu are
  const [open, setOpen] = useState(false)
  const [max, setMax] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api(`/items/${item.id}/auto-bid`)
      .then((data) => setCurrent(data.maxAmount))
      .catch(() => setCurrent(null))
  }, [item.id])

  async function save(method, body) {
    setError('')
    setBusy(true)
    try {
      const data = await api(`/items/${item.id}/auto-bid`, { method, body })
      setCurrent(data.maxAmount)
      setOpen(false)
      await onChange()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (current === undefined) return null
  const exceeded = current != null && Number(item.currentPrice) > Number(current)

  return (
    <div className="rounded-xl bg-indigo-50/70 p-3 ring-1 ring-indigo-100">
      {current != null && !open ? (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-sm text-indigo-900">
            <Icon name="robot" size={18} /> Licitezi automat pana la <span className="font-semibold">{formatPrice(current)}</span>
          </p>
          {exceeded && <p className="text-xs font-medium text-red-600">Maximul tau a fost depasit de alta oferta.</p>}
          <div className="flex gap-3 text-xs font-semibold">
            <button type="button" onClick={() => setOpen(true)} className="text-indigo-600 hover:text-indigo-500">
              Schimba maximul
            </button>
            <button type="button" disabled={busy} onClick={() => save('DELETE')} className="text-red-600 hover:text-red-500">
              Opreste
            </button>
          </div>
        </div>
      ) : !open ? (
        <button type="button" onClick={() => setOpen(true)} className="w-full text-left text-sm">
          <span className="flex items-center gap-1.5 font-semibold text-indigo-700">
            <Icon name="robot" size={20} /> Licitare automata
          </span>
          <span className="block text-xs text-indigo-900/80">
            Spune suma maxima si licitam noi pentru tine, cu pasul minim, doar cat e nevoie.
          </span>
        </button>
      ) : (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-indigo-700">
            <Icon name="robot" size={18} /> Licitez automat pana la suma de
          </p>
          {error && <Alert>{error}</Alert>}
          <div className="flex gap-2">
            <Input
              type="number"
              step="0.01"
              min={minimum}
              placeholder={`de la ${minimum} RON`}
              aria-label="Licitez automat pana la suma de"
              value={max}
              onChange={(e) => setMax(e.target.value)}
            />
            <Button type="button" loading={busy} disabled={!max} onClick={() => save('PUT', { maxAmount: Number(max) })}>
              Activeaza
            </Button>
          </div>
          <p className="text-xs text-indigo-900/80">
            Suma ramane secreta. Daca altcineva liciteaza, raspundem automat cu pasul minim, dar nu mai mult de atat.
          </p>
          <button type="button" onClick={() => setOpen(false)} className="text-xs font-medium text-slate-500 hover:text-slate-700">
            Renunta
          </button>
        </div>
      )}
    </div>
  )
}

// Live price of a running Dutch auction (ticks every second, drops every minute)
function LiveDutchPrice({ item }) {
  const price = dutchPrice(item, useNow())
  return (
    <span key={price} className="inline-block origin-left animate-price-flash text-sky-700">
      {formatPrice(price)}
    </span>
  )
}

// Dutch auction: no bids; the first one to accept the current (dropping) price wins
function DutchPanel({ item, wallet, onBuy }) {
  const now = useNow()
  const [error, setError] = useState('')
  const [buying, setBuying] = useState(false)
  const price = dutchPrice(item, now)
  const start = Number(item.startPrice)
  const floor = Number(item.floorPrice)
  const progress = start > floor ? (start - price) / (start - floor) : 1
  const secondsToDrop = 60 - (Math.floor((now - parseDate(item.startTime).getTime()) / 1000) % 60)

  async function buy() {
    if (!window.confirm(`Cumperi "${item.name}" acum cu ${formatPrice(price)}? Licitatia se incheie imediat.`)) return
    setError('')
    setBuying(true)
    try {
      saveReceipt(await api(`/items/${item.id}/buy-now`, { method: 'POST' }))
      await onBuy()
    } catch (err) {
      setError(err.message)
      setBuying(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-sky-50 p-4 ring-1 ring-sky-100">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-900">
          <Icon name="trendDown" size={18} /> Licitatie olandeza
        </p>
        <p className="mt-1 text-xs text-sky-900/75">
          Pretul scade cu {formatPrice(item.priceDrop)} in fiecare minut, pana la {formatPrice(item.floorPrice)}. Primul
          care cumpara castiga.
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-sky-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all duration-700"
            style={{ width: `${Math.min(100, progress * 100)}%` }}
          />
        </div>
        <p className="mt-2 text-xs font-medium text-sky-900/80">
          {price <= floor ? 'Pretul a ajuns la minim.' : `Urmatoarea scadere in ${secondsToDrop}s`}
        </p>
      </div>
      <Alert>{error}</Alert>
      <button
        type="button"
        onClick={buy}
        disabled={buying}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 py-3 text-base font-semibold text-white shadow-md transition hover:brightness-110 disabled:opacity-50"
      >
        <Icon name="bolt" size={20} mono /> Cumpara acum cu {formatPrice(price)}
      </button>
      {wallet && (
        <p className="text-center text-xs text-slate-500">
          Disponibil in portofel: <span className="font-semibold text-slate-700">{formatPrice(wallet.available)}</span>
        </p>
      )}
    </div>
  )
}
