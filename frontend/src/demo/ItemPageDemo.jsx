// Item page layouts for the owner to choose from (2026-12-12: "too many things when I open a listing"): a small
// photo before the title, only the heart (no "Urmareste" text) and the rest folded away in four different ways.
// Everything runs on a real listing with the real bid panel; the chosen layout then replaces pages/ItemDetail.jsx.
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, formatDate, formatPrice, timeAgo } from '../api.js'
import { dealFor } from './demoDeals.js'
import ActionButtons from '../components/ActionButtons.jsx'
import { BidList, BottomSheet, Fold, MoreItems, MoreMenu, PriceBlock, SellerRow, TitleTags, titleFacts, usePresence } from '../components/ListingParts.jsx'
import { useAuth } from '../auth.jsx'
import { attributeText, findCategory, locateSubcategory, useAttributes, useCategories, useCategoryTree } from '../categories.js'
import Countdown from '../components/Countdown.jsx'
import ItemImage from '../components/ItemImage.jsx'
import PriceEstimate from '../components/PriceEstimate.jsx'
import Questions from '../components/Questions.jsx'
import { deliveryLabel } from '../components/LocationFields.jsx'
import { Icon } from '../components/icons.jsx'
import { Loading } from '../components/ui.jsx'
import { isItemChange, useAuctionEvents } from '../events.jsx'
import { WatchButton } from '../watchlist.jsx'
import { BidPanel } from '../pages/ItemDetail.jsx'
import { scrollPageTo } from '../pageScroll.js'

const VARIANTS = [
  ['5', 'Varianta ta'],
  ['1', 'Acordeon'],
  ['2', 'File'],
  ['3', 'Fisa de jos'],
  ['4', 'Minimal'],
]

export default function ItemPageDemo() {
  const [params, setParams] = useSearchParams()
  const variant = VARIANTS.some(([key]) => key === params.get('v')) ? params.get('v') : '5'
  const [fallback, setFallback] = useState(null)
  const itemId = params.get('item') || fallback
  const data = useListing(itemId)

  // no listing given: the auction ending soonest that has a photo
  useEffect(() => {
    if (itemId) return
    api('/items/search?size=12&sort=ending', { auth: false })
      .then((page) => setFallback(String((page.items.find((item) => item.imageUrl) ?? page.items[0])?.id ?? '')))
      .catch(() => {})
  }, [itemId])
  // another listing picked from the lists at the bottom: start at the top
  useEffect(() => {
    scrollPageTo(0) // a block body: an effect must not return anything
  }, [itemId])

  if (!data.item) return <Loading />
  const pick = (key) => setParams({ item: String(data.item.id), v: key }, { replace: true })
  const View = { 1: Accordion, 2: Tabs, 3: Sheet, 4: Minimal, 5: Showcase }[variant]
  return (
    <div className="mx-auto max-w-2xl">
      <div role="tablist" aria-label="Varianta paginii" className="mb-4 flex gap-1 overflow-x-auto rounded-full bg-white/80 p-1 ring-1 ring-slate-200">
        {VARIANTS.map(([key, name]) => (
          <button
            key={key}
            role="tab"
            aria-selected={variant === key}
            onClick={() => pick(key)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${variant === key ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {key}. {name}
          </button>
        ))}
      </div>
      <View {...data} />
    </div>
  )
}

function useListing(id) {
  const { user } = useAuth()
  const [item, setItem] = useState(null)
  const [bids, setBids] = useState([])
  const load = useCallback(() => {
    if (!id) return
    Promise.all([api(`/items/${id}`, { auth: false }), api(`/bids/${id}`, { auth: false })])
      .then(([itemData, bidData]) => {
        setItem(itemData)
        setBids(bidData)
      })
      .catch(() => {})
  }, [id])
  useEffect(load, [load])
  useAuctionEvents((event) => event.itemId === Number(id) && isItemChange(event) && load())
  const tree = useCategoryTree()
  const categories = useCategories()
  const place = locateSubcategory(tree, item?.subcategoryId)
  const definitions = useAttributes((place?.leaf ?? place?.group)?.slug)
  const details = item
    ? [
        ['Categorie', `${findCategory(categories, item.category).label}${place ? ` › ${(place.leaf ?? place.group).name}` : ''}`],
        ...definitions.filter((d) => item.attributes?.[d.key]).map((d) => [d.label, attributeText(d, item.attributes[d.key])]),
        ['Livrare', `${item.county ? `jud. ${item.county} · ` : ''}${deliveryLabel(item.delivery)}`],
        ['Pret de pornire', formatPrice(item.startPrice)],
        [item.active ? 'Se termina' : 'S-a terminat', formatDate(item.endTime)],
      ]
    : []
  return { item, bids, user, load, details }
}

/* ---------- shared pieces ---------- */

// small main photo, title, place and the heart - the first thing on every variant
function TitleRow({ item }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
        <ItemImage item={item} small className="h-full w-full object-cover" sizes="56px" />
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="line-clamp-2 text-lg leading-snug font-bold text-slate-900">{item.name}</h1>
        <p className="truncate text-xs text-slate-500">
          {item.seller?.username}
          {item.county && ` · jud. ${item.county}`}
        </p>
      </div>
      <WatchButton item={item} />
    </div>
  )
}

function PriceRow({ item, bids }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div>
        <p className="text-xs font-medium text-slate-500">{bids.length ? 'Oferta curenta' : 'Pret de pornire'}</p>
        <p className="text-3xl font-bold tracking-tight text-slate-900">{formatPrice(item.currentPrice)}</p>
        <p className="text-xs text-slate-500">{bids.length === 1 ? '1 oferta' : `${bids.length} oferte`}</p>
      </div>
      <Countdown endTime={item.endTime} active={item.active} startTime={item.startTime} />
    </div>
  )
}

// "Liciteaza" opens the real bid panel in a sheet; on phones the bar stays above the bottom navigation
function ActionBar({ item, bids, user, load }) {
  const [open, setOpen] = useState(false)
  if (!item.active) return null
  return (
    <>
      <div className="fixed inset-x-0 bottom-16 z-30 border-t border-slate-200 bg-white px-4 py-2.5 shadow-[0_-4px_16px_rgb(15_23_42/0.06)] sm:static sm:mt-4 sm:rounded-2xl sm:border sm:px-4">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-bold text-slate-900">{formatPrice(item.currentPrice)}</p>
            <p className="text-xs text-slate-500">min. {formatPrice(item.minimumBid)}</p>
          </div>
          {item.buyNowAvailable && (
            <button onClick={() => setOpen(true)} className="rounded-full px-4 py-2.5 text-sm font-semibold text-indigo-700 ring-1 ring-indigo-200">
              Cumpara acum
            </button>
          )}
          <button onClick={() => setOpen(true)} className="rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500">
            Liciteaza
          </button>
        </div>
      </div>
      {open && (
        <BottomSheet title="Liciteaza" onClose={() => setOpen(false)}>
          <BidPanel item={item} user={user} isSeller={item.seller?.id === user?.id} leadingBid={bids[0]} onBid={load} />
        </BottomSheet>
      )}
    </>
  )
}

function Description({ item, clamp = false }) {
  const [more, setMore] = useState(false)
  const text = item.description || 'Fara descriere.'
  return (
    <div>
      <p className={`whitespace-pre-line text-sm text-slate-700 ${clamp && !more ? 'line-clamp-3' : ''}`}>{text}</p>
      {clamp && text.length > 160 && (
        <button onClick={() => setMore(!more)} className="mt-1 text-sm font-semibold text-indigo-700">
          {more ? 'mai putin' : 'mai mult'}
        </button>
      )}
    </div>
  )
}

function DetailList({ details }) {
  return (
    <dl className="divide-y divide-slate-100">
      {details.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-2.5 text-sm">
          <dt className="text-slate-500">{label}</dt>
          <dd className="text-right font-semibold text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Photo({ item, tall = false }) {
  return (
    <div className={`overflow-hidden rounded-2xl bg-slate-100 ${tall ? 'aspect-square' : 'aspect-[16/10]'}`}>
      <ItemImage item={item} full className="h-full w-full object-cover" sizes="(min-width: 672px) 672px, 100vw" />
    </div>
  )
}

/* ---------- 1. Accordion: everything on one page, folded ---------- */

function Accordion({ item, bids, user, load, details }) {
  return (
    <div className="space-y-4 pb-28 sm:pb-0">
      <Photo item={item} />
      <div className="space-y-4 rounded-2xl bg-white/80 p-4 ring-1 ring-slate-200">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <TitleRow item={item} />
          </div>
          <MoreMenu item={item} user={user} chatTo={`/demo/chat-plata?ecran=mesaje&item=${item.id}`} />
        </div>
        <PriceRow item={item} bids={bids} />
      </div>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white/80 ring-1 ring-slate-200">
        <Fold title="Descriere" open>
          <Description item={item} />
        </Fold>
        <Fold title="Detalii" hint={`${details.length}`}>
          <DetailList details={details} />
        </Fold>
        <Fold title="Oferte si evolutia pretului" hint={`${bids.length}`}>
          <BidList item={item} bids={bids} limit={10} />
        </Fold>
        <Fold title="Cat valoreaza?">
          <PriceEstimate item={item} />
        </Fold>
        <Fold title="Intrebari">
          <Questions item={item} user={user} />
        </Fold>
      </div>
      <ActionBar item={item} bids={bids} user={user} load={load} />
    </div>
  )
}

/* ---------- 2. Tabs: one section at a time, like a store app ---------- */

function Tabs({ item, bids, user, load, details }) {
  const tabs = [
    ['Descriere', () => <Description item={item} />],
    ['Detalii', () => <DetailList details={details} />],
    [`Oferte (${bids.length})`, () => <BidList item={item} bids={bids} limit={10} />],
    ['Intrebari', () => <Questions item={item} user={user} />],
  ]
  const [tab, setTab] = useState(0)
  const Body = tabs[tab][1]
  return (
    <div className="space-y-4 pb-28 sm:pb-0">
      <Photo item={item} />
      <div className="space-y-4 rounded-2xl bg-white/80 p-4 ring-1 ring-slate-200">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <TitleRow item={item} />
          </div>
          <MoreMenu item={item} user={user} chatTo={`/demo/chat-plata?ecran=mesaje&item=${item.id}`} />
        </div>
        <PriceRow item={item} bids={bids} />
      </div>
      <div className="rounded-2xl bg-white/80 ring-1 ring-slate-200">
        <div role="tablist" className="flex overflow-x-auto border-b border-slate-200 px-2">
          {tabs.map(([name], index) => (
            <button
              key={name}
              role="tab"
              aria-selected={tab === index}
              onClick={() => setTab(index)}
              className={`shrink-0 border-b-2 px-3 py-3 text-sm font-semibold ${tab === index ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500'}`}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="p-4">
          <Body />
        </div>
      </div>
      <ActionBar item={item} bids={bids} user={user} load={load} />
    </div>
  )
}

/* ---------- 3. Sheet: a big photo and three facts; everything else slides up from the bottom ---------- */

function Sheet({ item, bids, user, load, details }) {
  const [open, setOpen] = useState(null)
  const facts = details.slice(1, 4)
  return (
    <div className="space-y-4 pb-28 sm:pb-0">
      <div className="relative">
        <Photo item={item} tall />
        <div className="absolute top-3 right-3">
          <MoreMenu item={item} user={user} chatTo={`/demo/chat-plata?ecran=mesaje&item=${item.id}`} />
        </div>
      </div>
      <TitleRow item={item} />
      <PriceRow item={item} bids={bids} />
      <div className="flex flex-wrap gap-2">
        {facts.map(([label, value]) => (
          <span key={label} className="rounded-full bg-white px-3 py-1.5 text-xs text-slate-600 ring-1 ring-slate-200">
            {label}: <b className="text-slate-900">{value}</b>
          </span>
        ))}
      </div>
      <Description item={item} clamp />
      <div className="grid grid-cols-3 gap-2">
        {[
          ['Detalii', 'tag'],
          [`Oferte (${bids.length})`, 'gavel'],
          ['Intrebari', 'chat'],
        ].map(([name, icon], index) => (
          <button key={name} onClick={() => setOpen(index)} className="flex flex-col items-center gap-1 rounded-2xl bg-white/80 py-3 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
            <Icon name={icon} size={22} /> {name}
          </button>
        ))}
      </div>
      {open === 0 && (
        <BottomSheet title="Detalii" onClose={() => setOpen(null)}>
          <DetailList details={details} />
        </BottomSheet>
      )}
      {open === 1 && (
        <BottomSheet title="Oferte" onClose={() => setOpen(null)}>
          <BidList item={item} bids={bids} limit={10} />
        </BottomSheet>
      )}
      {open === 2 && (
        <BottomSheet title="Intrebari" onClose={() => setOpen(null)}>
          <Questions item={item} user={user} />
        </BottomSheet>
      )}
      <ActionBar item={item} bids={bids} user={user} load={load} />
    </div>
  )
}

/* ---------- 4. Minimal: only the essentials and one "Mai multe" list ---------- */

function Minimal({ item, bids, user, load, details }) {
  const [more, setMore] = useState(false)
  return (
    <div className="space-y-4 pb-28 sm:pb-0">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <TitleRow item={item} />
        </div>
        <MoreMenu item={item} user={user} chatTo={`/demo/chat-plata?ecran=mesaje&item=${item.id}`} />
      </div>
      <Photo item={item} />
      <PriceRow item={item} bids={bids} />
      <Description item={item} clamp />
      <button
        onClick={() => setMore(!more)}
        aria-expanded={more}
        className="flex w-full items-center justify-between rounded-2xl bg-white/80 px-4 py-3 text-sm font-semibold text-slate-800 ring-1 ring-slate-200"
      >
        {more ? 'Ascunde detaliile' : 'Detalii, oferte si intrebari'}
        <span className={`text-slate-400 transition ${more ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {more && (
        <div className="space-y-6 rounded-2xl bg-white/80 p-4 ring-1 ring-slate-200">
          <DetailList details={details} />
          <BidList item={item} bids={bids} limit={10} />
          <Questions item={item} user={user} />
        </div>
      )}
      <ActionBar item={item} bids={bids} user={user} load={load} />
    </div>
  )
}

/* ---------- 5. The owner's layout (2026-12-12) ---------- */

// what the buyer pays on top of the price: buyer protection, the same 2 RON + 5% as the checkout demo
const withFees = (price) => Math.round((price + 2 + price * 0.05) * 100) / 100

function Showcase({ item, bids, user, load, details }) {
  const [full, setFull] = useState(false)
  // "Liciteaza" in the seller chat comes back here with the bid sheet open (?liciteaza=1)
  const [bidding, setBidding] = useState(() => new URLSearchParams(window.location.search).get('liciteaza') === '1')
  const attributes = item.attributes ?? {}
  const price = Number(item.currentPrice)
  const deal = dealFor(item.id)
  const buyPrice = deal ?? (item.buyNowAvailable ? Number(item.buyNowPrice) : null)
  const presence = usePresence(item.id)
  const categories = useCategories()
  const place = locateSubcategory(useCategoryTree(), item.subcategoryId)
  const { kicker, tags } = titleFacts(item, findCategory(categories, item.category).label, place)
  // "mai multe": everything the listing has - category, every characteristic, delivery, prices, dates, seller
  const table = [
    ...details,
    item.buyNowPrice && ['Cumpara acum', formatPrice(item.buyNowPrice)],
    ['Pret curent', formatPrice(item.currentPrice)],
    ['Oferte', String(bids.length)],
    item.createdAt && ['Incarcat', formatDate(item.createdAt)],
    ['Vanzator', item.seller?.username],
  ].filter((row) => row && row[1])
  return (
    // narrower than the page, so the listing has room around it
    <div className="mx-auto max-w-md space-y-7 px-3 pb-40 sm:px-0 sm:pb-0">
      <div className="relative">
        <div className="aspect-[4/3] overflow-hidden rounded-3xl bg-slate-100">
          <ItemImage item={item} full className="h-full w-full object-cover" sizes="(min-width: 448px) 448px, 100vw" />
        </div>
        <div className="absolute top-3 right-3">
          <MoreMenu item={item} user={user} chatTo={`/demo/chat-plata?ecran=mesaje&item=${item.id}`} />
        </div>
        <div className="absolute right-3 bottom-3">
          <WatchButton item={item} />
        </div>
      </div>

      <div>
        {kicker && <p className="mb-1 truncate text-xs font-semibold tracking-wide text-indigo-700 uppercase">{kicker}</p>}
        <h1 className="text-[17px] leading-snug font-bold text-slate-900">{item.name}</h1>
        <TitleTags tags={tags} />
        {/* how many watch it and when it was put up */}
        <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
          {presence.watchers > 0 && (
            <span className="flex items-center gap-1">
              <Icon name="heart" size={14} mono />
              {`${presence.watchers} urmaresc`}
            </span>
          )}
          {item.createdAt && <span>{`Incarcat ${timeAgo(item.createdAt, Date.now())}`}</span>}
        </p>
        <div className="mt-5">
          <PriceBlock item={item} price={price} bids={bids} fees={withFees} />
        </div>
      </div>

      <section className="rounded-2xl bg-white/80 p-5 ring-1 ring-slate-200">
        <h2 className="text-[15px] font-medium text-slate-900">Descriere</h2>
        <p className="mt-1.5 truncate text-sm text-slate-700">{item.description || 'Fara descriere.'}</p>
        <button onClick={() => setFull(true)} className="mt-1.5 text-sm font-medium text-emerald-700 hover:underline">
          mai multe
        </button>
      </section>

      {/* for whoever is interested: folded until opened, the estimate first */}
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white/80 ring-1 ring-slate-200">
        <Fold title="Cat valoreaza?">
          <PriceEstimate item={item} />
        </Fold>
        <Fold title="Oferte si evolutia pretului" hint={`${bids.length}`}>
          <BidList item={item} bids={bids} limit={10} />
        </Fold>
      </div>

      <SellerRow item={item} askTo={`/demo/chat-plata?ecran=mesaje&item=${item.id}`} />

      <MoreItems item={item} linkTo={(other) => `/demo/pagina-obiect?item=${other.id}&v=5`} />

      {full && (
        <BottomSheet title="Descriere si detalii" onClose={() => setFull(false)}>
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
      {bidding && (
        <BottomSheet title="Liciteaza" onClose={() => setBidding(false)}>
          <BidPanel item={item} user={user} isSeller={item.seller?.id === user?.id} leadingBid={bids[0]} onBid={load} />
        </BottomSheet>
      )}

      {/* always at the bottom while scrolling: an offer goes to the chat with the seller, buying to the checkout */}
      {item.active && item.seller?.id !== user?.id && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-4px_16px_rgb(15_23_42/0.06)] sm:static sm:rounded-2xl sm:border sm:shadow-none">
          <div className="mx-auto max-w-md">
            <ActionButtons
              offer={{ label: 'Fa o oferta', to: `/demo/chat-plata?ecran=mesaje&item=${item.id}&oferta=1` }}
              bid={item.auctionType !== 'DUTCH' && { label: 'Liciteaza', onClick: () => setBidding(true) }}
              buy={buyPrice && { label: 'Cumpara', to: `/demo/chat-plata?ecran=cumpara&item=${item.id}` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}

