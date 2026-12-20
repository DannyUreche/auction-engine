// The pieces of the listing page (owner's layout, 2026-12-12): used by pages/ItemDetail.jsx and by the layout
// demos in demo/ItemPageDemo.jsx.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { api, formatPrice, getToken } from '../api.js'
import { convert, formatAmount, useFx } from '../fx.js'
import { locateSubcategory, useCategoryTree } from '../categories.js'
import { useWatchlist } from '../watchlist.jsx'
import { pageWatched } from '../pollVisible.js'
import Countdown from './Countdown.jsx'
import ActionDots from './ActionDots.jsx'
import { SwipePhotos } from './ItemImage.jsx'
import PriceChart from './PriceChart.jsx'
import ShareButton from './ShareButton.jsx'
import ReportButton from './ReportButton.jsx'
import CollectionButton from './CollectionButton.jsx'
import { useDismiss } from './CategoryMenu.jsx'
import { Icon } from './icons.jsx'

// A sheet from the bottom on phones, a centred dialog from sm up; on <body> so no blurred parent traps it
export function BottomSheet({ title, onClose, children }) {
  useEffect(() => {
    const escape = (event) => event.key === 'Escape' && onClose()
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [onClose])
  return createPortal(
    // phones: a sheet from the bottom; computers: a box on the right side of the screen (owner, 2026-12-12)
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-stretch sm:justify-end sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-lg animate-slide-in flex-col rounded-t-3xl bg-white sm:max-h-none sm:max-w-md sm:rounded-3xl sm:shadow-2xl"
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

// A section that opens on a tap
export function Fold({ title, hint, open: initial = false, children }) {
  const [open, setOpen] = useState(initial)
  return (
    <section>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className="flex-1 text-[15px] font-medium text-slate-900">{title}</span>
        {hint && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{hint}</span>}
        <span className={`text-slate-400 transition ${open ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  )
}

// The price chart and the bids (all of them, or the first `limit`)
export function BidList({ item, bids, user, limit, children }) {
  if (!bids.length) return <p className="text-sm text-slate-500">Nicio oferta inca. Fii primul care liciteaza!</p>
  return (
    <div className="space-y-4">
      {children}
      <PriceChart startPrice={item.startPrice} bids={bids} />
      <ul className="divide-y divide-slate-100">
        {(limit ? bids.slice(0, limit) : bids).map((bid, index) => (
          <li key={bid.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate text-slate-700">
              {bid.bidder?.username}
              {user && bid.bidder?.id === user.id && <span className="text-slate-500"> (tu)</span>}
              {bid.automatic && <span className="ml-1.5 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">automat</span>}
              {index === 0 && (
                <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">{item.active ? 'conduce' : 'castigatoare'}</span>
              )}
            </span>
            <span className="shrink-0 font-semibold text-slate-900">{formatPrice(bid.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// the rarely used actions behind one "⋯" button; kept mounted so their dialogs survive the menu closing
export function MoreMenu({ item, user, chatTo }) {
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
        {chatTo && (
          <Link to={chatTo} className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <Icon name="chat" size={18} /> Scrie vanzatorului
          </Link>
        )}
        {user && user.id !== item.seller?.id && <ReportButton item={item} />}
      </div>
    </div>
  )
}

// The same presence heartbeat as the live room (one random id per tab, every 15 s): returns { viewers, watchers }
export function usePresence(itemId) {
  const [presence, setPresence] = useState({ viewers: 0, watchers: 0 })
  // tapping the heart changes the count at once, not only at the next heartbeat
  // (only once the watchlist has loaded, else its first load would look like a tap)
  const { isWatched, loaded } = useWatchlist()
  const watching = isWatched(itemId)
  const seen = useRef(null)
  useEffect(() => {
    if (!loaded) return
    if (seen.current === null || seen.current === watching) {
      seen.current = watching
      return
    }
    setPresence((p) => ({ ...p, watchers: Math.max(0, p.watchers + (watching ? 1 : -1)) }))
    seen.current = watching
  }, [watching, loaded])
  useEffect(() => {
    let session = sessionStorage.getItem('tab-id')
    if (!session) {
      session = Math.random().toString(36).slice(2) + Date.now().toString(36)
      sessionStorage.setItem('tab-id', session)
    }
    // Only while someone looks at the page (pollVisible.js): a listing left open on a screen nobody touches beat every
    // 15 s all night, and for a logged-in visitor each beat also writes the time spent on it, which kept the free
    // database awake (it is billed by the hours it is awake). It beats again at the first touch.
    const beat = () => {
      if (!pageWatched()) return
      const headers = { 'Content-Type': 'application/json' }
      if (getToken()) headers.Authorization = `Bearer ${getToken()}`
      fetch(`/api/items/${itemId}/presence`, { method: 'POST', headers, body: JSON.stringify({ session }) })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => data && setPresence({ viewers: data.viewers ?? 0, watchers: data.watchers ?? 0 }))
        .catch(() => {})
    }
    const leave = () =>
      navigator.sendBeacon?.(`/api/items/${itemId}/presence/leave`, new Blob([JSON.stringify({ session })], { type: 'application/json' }))
    beat()
    const id = setInterval(beat, 15000)
    document.addEventListener('visibilitychange', beat)
    window.addEventListener('pagehide', leave)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', beat)
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [itemId])
  return presence
}

// The price with a RON/EUR switch, optionally the price with fees under it, then the bids and the time left.
// `fees(price)` is only passed where fees exist (the demo); `value` replaces the plain price (Dutch live price).
export function PriceBlock({ item, price, bids, fees, label, value }) {
  const fx = useFx()
  const ecb = fx?.sources?.find((source) => source.id === 'ecb')
  const [euro, setEuro] = useState(false)
  const inEuro = euro && convert(ecb, 1, 'RON', 'EUR') != null
  const show = (ron) => (inEuro ? `${formatAmount(convert(ecb, ron, 'RON', 'EUR'), 'EUR')} EUR` : formatPrice(ron))
  return (
    <div>
      {label && <p className="text-xs font-medium text-slate-500">{label}</p>}
      <div className="flex items-center gap-3">
        <div className="text-xl font-semibold text-slate-900">{value && !inEuro ? value : show(price)}</div>
        <button
          onClick={() => setEuro(!euro)}
          aria-pressed={inEuro}
          disabled={!ecb}
          className="rounded-full px-2.5 py-1 text-xs font-bold text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40"
        >
          {inEuro ? 'RON' : 'EUR'}
        </button>
      </div>
      {fees && (
        <p className="mt-1 text-sm font-medium text-emerald-700">
          {show(fees(price))} <span className="font-normal text-slate-500">(cu taxe)</span>
        </p>
      )}
      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
        <span>{bids.length === 1 ? '1 oferta' : `${bids.length} oferte`}</span>
        <Countdown endTime={item.endTime} active={item.active} startTime={item.startTime} />
      </p>
    </div>
  )
}

// The seller on one line: initial, name (and whatever `extra` brings), "Intreaba"
export function SellerRow({ item, askTo, extra }) {
  const name = item.seller?.username ?? ''
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-white/80 p-4 ring-1 ring-slate-200">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-indigo-100 font-bold text-indigo-700">{name[0]?.toUpperCase()}</span>
      <div className="min-w-0 flex-1">
        <Link to={`/users/${encodeURIComponent(name)}`} className="block truncate text-[15px] font-medium text-slate-900 hover:underline">
          {name}
        </Link>
        {extra}
      </div>
      {askTo && (
        <Link
          to={askTo}
          className="flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
        >
          <Icon name="chat" size={16} /> Intreaba
        </Link>
      )}
    </div>
  )
}

// two tabs at the end: the seller's other listings and similar ones from the same subcategory (or category)
export function MoreItems({ item, linkTo = (other) => `/items/${other.id}` }) {
  const tree = useCategoryTree()
  const place = locateSubcategory(tree, item.subcategoryId)
  const slug = (place?.leaf ?? place?.group)?.slug
  const [tab, setTab] = useState(0)
  const [lists, setLists] = useState([null, null])
  const others = (items) => (items ?? []).filter((other) => other.id !== item.id).slice(0, 6)
  // the seller's other listings: just the 7 newest (their whole public profile was ~100 KB out of the database)
  useEffect(() => {
    let alive = true
    api(`/items/by-seller?username=${encodeURIComponent(item.seller?.username ?? '')}&size=7`, { auth: false })
      .then((items) => alive && setLists((current) => [others(items), current[1]]))
      .catch(() => alive && setLists((current) => [[], current[1]]))
    return () => {
      alive = false
    }
  }, [item.id, item.seller?.username]) // eslint-disable-line react-hooks/exhaustive-deps
  // similar ones: asked once, after the category tree has loaded (the subcategory's slug comes from it)
  const treeReady = !item.subcategoryId || tree.length > 0
  useEffect(() => {
    if (!treeReady) return
    let alive = true
    api(`/items/search?cat=${item.category}&size=7${slug ? `&sub=${slug}` : ''}`, { auth: false })
      .then((page) => alive && setLists((current) => [current[0], others(page.items)]))
      .catch(() => alive && setLists((current) => [current[0], []]))
    return () => {
      alive = false
    }
  }, [item.id, item.category, slug, treeReady]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = lists[tab]
  return (
    <section className="rounded-2xl bg-white/80 ring-1 ring-slate-200">
      <div role="tablist" className="flex border-b border-slate-200">
        {['Articolele vanzatorului', 'Articole similare'].map((name, index) => (
          <button
            key={name}
            role="tab"
            aria-selected={tab === index}
            onClick={() => setTab(index)}
            className={`flex-1 border-b-2 px-2 py-3 text-sm font-semibold ${tab === index ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500'}`}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="p-3">
        {shown == null ? (
          <p className="p-4 text-center text-sm text-slate-500">Se incarca...</p>
        ) : shown.length === 0 ? (
          <p className="p-4 text-center text-sm text-slate-500">Nimic de aratat aici inca.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {shown.map((other) => (
              <Link key={other.id} to={linkTo(other)} className="min-w-0">
                <div className="relative overflow-hidden rounded-xl bg-slate-100">
                  <SwipePhotos item={other} aspect="aspect-square" />
                  <ActionDots item={other} className="absolute top-1.5 right-1.5 z-10" />
                </div>
                <p className="mt-1.5 text-sm font-bold text-slate-900">{formatPrice(other.currentPrice)}</p>
                <p className="truncate text-xs text-slate-600">{other.name}</p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

// The facts above and under the title: what it is (subcategory, else category) and the brand; the important
// characteristics as tags, the condition in green
export function titleFacts(item, categoryLabel, place) {
  const attributes = item.attributes ?? {}
  const kicker = [(place?.leaf ?? place?.group)?.name ?? categoryLabel, attributes.marca].filter(Boolean).join(' · ')
  const tags = [
    attributes.stare && [attributes.stare, true],
    attributes.marime && [attributes.marime],
    attributes.memorie && [attributes.memorie],
    item.county && [item.county],
  ].filter(Boolean)
  return { kicker, tags }
}

export function TitleTags({ tags }) {
  if (!tags.length) return null
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      {tags.map(([tag, condition]) => (
        <span
          key={tag}
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${condition ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-white text-slate-700 ring-slate-200'}`}
        >
          {tag}
        </span>
      ))}
    </div>
  )
}
