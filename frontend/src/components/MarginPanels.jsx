import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router'
import { formatPrice, timeAgo } from '../api.js'
import { useLiveBids } from '../hero/useLiveBids.js'
import { DealCalendar } from './DealCalendar.jsx'
import { useAuctionEvents } from '../events.jsx'
import { useMedia } from '../useMedia.js'

// The empty margins of wide screens, from real activity (layout chosen by the owner on 2026-12-03):
//   left   BidTape       - the latest bids sliding in like a stock-exchange tape, over the whole margin
//   right  DealCalendar  - the running and next seasonal discount campaigns like a desk calendar, over the whole margin
//          (the currency converter is the floating CurrencyButton in the corner under it)
// Wide screens (>= 1500 px, where the margins are empty) show both panels; every smaller screen (laptops, tablets,
// phones) gets LiveDock instead: a floating LIVE button with the gavel and the last amount, which opens the same tape
// and calendar in a drawer (a bottom sheet on phones).
export default function MarginPanels() {
  const { pathname } = useLocation()
  // The same shared request as the hero and the market strip (useLiveBids), refreshed on live bids
  const bids = useLiveBids(null, 40)
  const [last, setLast] = useState(null) // the latest live event: { type, amount, username, itemId, at }
  useAuctionEvents((event) => {
    if (event.type !== 'bid' && !(event.type === 'closed' && event.username)) return
    setLast({ ...event, at: Date.now() })
  })

  const live = bids.length > 0
  // The side panels belong to the home page only (owner's choice, 2026-12-03); other pages keep clean margins.
  // Below 1500 px they are not built at all (hidden with CSS they still cost a phone their whole render).
  const wide = useMedia('(min-width: 1500px)')
  const quiet = pathname !== '/' || !wide
  // Both panels run the full height and stop above the Feedback button (left), the right one at the same height
  return (
    <>
      <LiveDock bids={bids} last={last} />
      {!quiet && (
        <div className="margin-panels hidden min-[1500px]:block">
          {live && (
            <div aria-hidden="true" className="margin-panel stay-dark left-4 top-24 bottom-[4.5rem]">
              <BidTape bids={bids} last={last} />
            </div>
          )}
          {/* the currency converter is the floating CurrencyButton under it */}
          <div aria-hidden="true" className="margin-panel stay-dark right-4 top-24 bottom-[4.5rem]">
            <DealCalendar />
          </div>
        </div>
      )}
    </>
  )
}

// ---------- Smaller screens: the LIVE dock ----------

function LiveDock({ bids, last }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState('tape')
  const [strike, setStrike] = useState(0)
  const { pathname } = useLocation()
  const amount = last?.type === 'bid' ? last.amount : bids[0]?.amount

  useEffect(() => {
    if (last?.type === 'bid') setStrike((n) => n + 1)
  }, [last])
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (event) => event.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // The live show stage is full screen and has its own live view
  if (bids.length === 0 || /^\/live\/\d+/.test(pathname)) return null
  return (
    <div className="min-[1500px]:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="live-dock stay-dark fixed right-4 bottom-4 z-30 flex max-sm:hidden items-center gap-2 rounded-full py-1.5 pr-3.5 pl-1.5 text-white"
      >
        <svg key={strike} viewBox="0 0 512 512" aria-hidden="true" className={`neon-gavel h-9 w-9 ${strike ? 'neon-strike' : ''}`}>
          <g fill="none" strokeLinecap="round">
            <g transform="rotate(45 300 190)">
              <rect x="205" y="138" width="190" height="104" rx="22" stroke="#22d3ee" strokeWidth="26" />
            </g>
            <path d="M258 232 140 350" stroke="#e879f9" strokeWidth="32" />
            <rect x="250" y="362" width="170" height="46" rx="20" stroke="#a78bfa" strokeWidth="26" />
          </g>
        </svg>
        <span className="flex flex-col items-start leading-none">
          <span className="live-dock-sign text-[11px] font-black tracking-[0.2em]">LIVE</span>
          <span className="sr-only"> </span>
          <span key={amount} className="live-dock-led mt-1 text-xs font-bold tabular-nums">{formatPrice(amount)}</span>
          <span className="sr-only"> - deschide activitatea live</span>
        </span>
      </button>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-sm sm:items-stretch sm:justify-end" onClick={() => setOpen(false)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Activitate live"
              onClick={(event) => event.stopPropagation()}
              className="live-sheet stay-dark flex h-[80vh] w-full flex-col overflow-hidden rounded-t-3xl text-white sm:h-full sm:w-[24rem] sm:rounded-none sm:rounded-l-3xl"
            >
              <div className="flex items-center gap-3 border-b border-white/10 p-4">
                <span className="neon-sign !text-3xl">LIVE</span>
                <span className="neon-led ml-auto">{formatPrice(amount)}</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Inchide"
                  className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-lg text-white ring-1 ring-white/20 hover:bg-white/20"
                >
                  ×
                </button>
              </div>
              <div className="flex gap-1 p-2" role="tablist" aria-label="Vizualizare">
                {[
                  ['tape', 'Oferte live'],
                  ['deals', 'Reduceri'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={`flex-1 rounded-xl px-3 py-2 text-sm font-semibold transition ${tab === key ? 'bg-white/15 text-white' : 'text-indigo-200 hover:bg-white/5'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1" role="tabpanel">
                {tab === 'tape' && <BidTape bids={bids} last={last} focusable />}
                {tab === 'deals' && <DealCalendar focusable title={false} />}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ---------- 1. Bid tape ----------

function BidTape({ bids, last, focusable = false }) {
  const now = Date.now()
  const fresh = last?.type === 'bid' && now - last.at < 4000 ? last : null
  return (
    <div className="flex h-full flex-col">
      <p className="flex items-center gap-2 px-3 pt-3 pb-2 text-[11px] font-bold tracking-widest text-indigo-200 uppercase">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
        </span>
        Oferte live
      </p>
      <div className="margin-scroll flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-2 pb-2">
        {bids.slice(0, 40).map((bid, i) => {
          const isNew = i === 0 && fresh && Number(fresh.amount) === Number(bid.amount)
          return (
            <Link
              key={bid.id}
              to={`/items/${bid.item?.id}`}
              tabIndex={focusable ? undefined : -1}
              className={`tape-tick block rounded-xl px-2.5 py-2 ring-1 transition hover:bg-white/10 ${isNew ? 'tape-new bg-emerald-400/10 ring-emerald-400/50' : 'bg-white/5 ring-white/10'}`}
            >
              <span className="flex items-center gap-1.5 text-sm font-bold text-white tabular-nums">
                <span className="text-emerald-400">▲</span> {formatPrice(bid.amount)}
              </span>
              <span className="block truncate text-[11px] text-indigo-200">{bid.item?.name}</span>
              <span className="block truncate text-[10px] text-slate-400">
                {bid.bidder?.username} · {timeAgo(bid.createdAt, now)}
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
