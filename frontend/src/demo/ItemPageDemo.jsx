// Item page layouts for the owner to choose from (2026-12-12: "too many things when I open a listing"): a small
// photo before the title, only the heart (no "Urmareste" text) and the rest folded away in four different ways.
// Everything runs on a real listing with the real bid panel; the chosen layout then replaces pages/ItemDetail.jsx.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router'
import { api, formatDate, formatPrice } from '../api.js'
import { useAuth } from '../auth.jsx'
import { attributeText, findCategory, locateSubcategory, useAttributes, useCategories, useCategoryTree } from '../categories.js'
import Countdown from '../components/Countdown.jsx'
import ItemImage from '../components/ItemImage.jsx'
import PriceChart from '../components/PriceChart.jsx'
import PriceEstimate from '../components/PriceEstimate.jsx'
import Questions from '../components/Questions.jsx'
import ShareButton from '../components/ShareButton.jsx'
import ReportButton from '../components/ReportButton.jsx'
import CollectionButton from '../components/CollectionButton.jsx'
import { deliveryLabel } from '../components/LocationFields.jsx'
import { useDismiss } from '../components/CategoryMenu.jsx'
import { Icon } from '../components/icons.jsx'
import { Loading } from '../components/ui.jsx'
import { isItemChange, useAuctionEvents } from '../events.jsx'
import { WatchButton } from '../watchlist.jsx'
import { BidPanel } from '../pages/ItemDetail.jsx'

const VARIANTS = [
  ['1', 'Acordeon'],
  ['2', 'File'],
  ['3', 'Fisa de jos'],
  ['4', 'Minimal'],
]

export default function ItemPageDemo() {
  const [params, setParams] = useSearchParams()
  const variant = VARIANTS.some(([key]) => key === params.get('v')) ? params.get('v') : '1'
  const [itemId, setItemId] = useState(params.get('item'))
  const data = useListing(itemId)

  // no listing given: the busiest open auction with a photo
  useEffect(() => {
    if (itemId) return
    api('/items/search?size=12&sort=ending', { auth: false })
      .then((page) => setItemId(String((page.items.find((item) => item.imageUrl) ?? page.items[0])?.id ?? '')))
      .catch(() => {})
  }, [itemId])

  if (!data.item) return <Loading />
  const pick = (key) => setParams({ item: String(data.item.id), v: key }, { replace: true })
  const View = { 1: Accordion, 2: Tabs, 3: Sheet, 4: Minimal }[variant]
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

function BottomSheet({ title, onClose, children }) {
  useEffect(() => {
    const escape = (event) => event.key === 'Escape' && onClose()
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-lg animate-slide-in flex-col rounded-t-3xl bg-white sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <p className="font-semibold text-slate-900">{title}</p>
          <button onClick={onClose} aria-label="Inchide" className="grid h-9 w-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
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

function BidList({ item, bids }) {
  if (!bids.length) return <p className="text-sm text-slate-500">Nicio oferta inca. Fii primul care liciteaza!</p>
  return (
    <div className="space-y-4">
      <PriceChart startPrice={item.startPrice} bids={bids} />
      <ul className="divide-y divide-slate-100">
        {bids.slice(0, 10).map((bid, index) => (
          <li key={bid.id} className="flex items-center justify-between py-2 text-sm">
            <span className="text-slate-700">
              {bid.bidder?.username}
              {index === 0 && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">conduce</span>}
            </span>
            <span className="font-semibold text-slate-900">{formatPrice(bid.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// the rarely used actions behind one "⋯" button; kept mounted so their dialogs survive the menu closing
function MoreMenu({ item, user }) {
  const [open, setOpen] = useState(false)
  const holder = useRef(null)
  useDismiss(open, setOpen, holder)
  return (
    <div ref={holder} className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Mai multe actiuni"
        className="grid h-9 w-9 place-items-center rounded-full bg-white/90 text-lg font-bold text-slate-600 shadow-sm ring-1 ring-slate-200"
      >
        ⋯
      </button>
      <div className={`absolute right-0 z-20 mt-2 w-56 space-y-3 rounded-2xl bg-white p-4 shadow-xl ring-1 ring-slate-200 ${open ? '' : 'hidden'}`}>
        <CollectionButton item={item} />
        <ShareButton item={item} />
        <Link to={`/demo/chat-plata?ecran=mesaje&item=${item.id}`} className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <Icon name="chat" size={18} /> Scrie vanzatorului
        </Link>
        {user && user.id !== item.seller?.id && <ReportButton item={item} />}
      </div>
    </div>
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
          <MoreMenu item={item} user={user} />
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
          <BidList item={item} bids={bids} />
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

function Fold({ title, hint, open: initial = false, children }) {
  const [open, setOpen] = useState(initial)
  return (
    <section>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className="flex-1 font-semibold text-slate-900">{title}</span>
        {hint && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{hint}</span>}
        <span className={`text-slate-400 transition ${open ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  )
}

/* ---------- 2. Tabs: one section at a time, like a store app ---------- */

function Tabs({ item, bids, user, load, details }) {
  const tabs = [
    ['Descriere', () => <Description item={item} />],
    ['Detalii', () => <DetailList details={details} />],
    [`Oferte (${bids.length})`, () => <BidList item={item} bids={bids} />],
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
          <MoreMenu item={item} user={user} />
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
          <MoreMenu item={item} user={user} />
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
          <BidList item={item} bids={bids} />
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
        <MoreMenu item={item} user={user} />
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
          <BidList item={item} bids={bids} />
          <Questions item={item} user={user} />
        </div>
      )}
      <ActionBar item={item} bids={bids} user={user} load={load} />
    </div>
  )
}
