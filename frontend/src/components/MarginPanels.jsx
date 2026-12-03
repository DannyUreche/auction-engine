import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router'
import { api, formatPrice, parseDate, timeAgo } from '../api.js'
import { themeOf, useCampaigns } from '../campaigns.js'
import CurrencyConverter from './CurrencyConverter.jsx'
import { useNow } from './Countdown.jsx'
import { Icon } from './icons.jsx'
import { useAuctionEvents } from '../events.jsx'
import { throttle } from '../throttle.js'

// The empty margins of wide screens, from real activity (layout chosen by the owner on 2026-12-03):
//   left   BidTape       - the latest bids sliding in like a stock-exchange tape, over the whole margin
//   right  DealCalendar  - the running and next seasonal discount campaigns on a glowing timeline, over the whole margin
// Wide screens (>= 1500 px, where the margins are empty) show both panels; every smaller screen (laptops, tablets,
// phones) gets LiveDock instead: a floating LIVE button with the gavel and the last amount, which opens the same tape
// and calendar in a drawer (a bottom sheet on phones).
export default function MarginPanels() {
  const { pathname } = useLocation()
  const [bids, setBids] = useState([])
  const [last, setLast] = useState(null) // the latest live event: { type, amount, username, itemId, at }

  // At most one request every 2 s, however many bids arrive (the animations still react to every bid)
  const load = useMemo(
    () =>
      throttle(() => {
        api('/bids/recent?limit=40', { auth: false })
          .then(setBids)
          .catch(() => {})
      }, 2000),
    [],
  )
  useEffect(() => {
    load()
  }, [load])
  useAuctionEvents((event) => {
    if (event.type !== 'bid' && !(event.type === 'closed' && event.username)) return
    setLast({ ...event, at: Date.now() })
    if (event.type === 'bid') load()
  })

  const live = bids.length > 0
  // The side panels belong to the home page only (owner's choice, 2026-12-03); other pages keep clean margins
  const quiet = pathname !== '/'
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
          <div className="margin-column right-4 top-24 bottom-[4.5rem]">
            <div aria-hidden="true" className="margin-card stay-dark min-h-0 flex-1">
              <DealCalendar />
            </div>
            <section aria-label="Convertor valutar" className="margin-card margin-scroll stay-dark shrink-0">
              <p className="flex items-center gap-2 px-3 pt-3 pb-2 text-[11px] font-bold tracking-widest text-indigo-200 uppercase">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
                Convertor valutar
              </p>
              <CurrencyConverter />
            </section>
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
        className="live-dock stay-dark fixed right-4 bottom-4 z-30 flex items-center gap-2 rounded-full py-1.5 pr-3.5 pl-1.5 text-white"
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
                {tab === 'deals' && <DealCalendar focusable />}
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
      <div className="tape-mask flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden px-2 pb-2">
        {bids.slice(0, 24).map((bid, i) => {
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

// ---------- Seasonal discount calendar ----------

const dayMonth = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', timeZone: 'Europe/Bucharest' })
const pad = (n) => String(n).padStart(2, '0')

// "3z 04h" while days are left, then "04:12:09"
function span(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(s / 86400)
  const hours = Math.floor(s / 3600) % 24
  return days > 0 ? `${days}z ${pad(hours)}h` : `${pad(hours)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
}

// The running and the next campaigns on a vertical line (variant 2 of the demos). Each one is a link to its page.
function DealCalendar({ focusable = false }) {
  const campaigns = useCampaigns()
  const now = useNow()
  const list = (campaigns ?? []).filter((c) => c.state !== 'ENDED' && parseDate(c.endsAt).getTime() > now).slice(0, 10)
  return (
    <div className="flex h-full flex-col">
      <p className="flex items-center gap-2 px-3 pt-3 pb-1 text-[11px] font-bold tracking-widest text-indigo-200 uppercase">
        <span className="deal-dot h-2 w-2 rounded-full bg-rose-400" />
        Calendarul reducerilor
      </p>
      {campaigns && list.length === 0 && <p className="px-3 text-xs text-slate-400">Nicio reducere programata acum.</p>}
      <ol className="deal-line tape-mask relative min-h-0 flex-1 overflow-hidden px-3 pt-2 pb-2">
        {list.map((campaign) => {
          const theme = themeOf(campaign.theme)
          const start = parseDate(campaign.startsAt).getTime()
          const end = parseDate(campaign.endsAt).getTime()
          const running = now >= start
          return (
            <li key={campaign.slug} className="relative mb-3 pl-6" style={{ '--deal': theme.neon }}>
              <span className={`deal-node ${running ? 'deal-node-now' : ''}`} />
              <Link
                to={`/campanii/${campaign.slug}`}
                tabIndex={focusable ? undefined : -1}
                className="block rounded-lg px-1.5 py-1 transition hover:bg-white/5"
              >
                <span className="flex items-start gap-1.5 text-[13px] leading-tight font-extrabold text-white">
                  <Icon name={theme.icon} size={15} mono className="mt-px shrink-0" />
                  <span className="line-clamp-2">{campaign.name}</span>
                </span>
                <span className="deal-meta block text-[11px] text-indigo-200">
                  {dayMonth.format(start)} - {dayMonth.format(end)} · pana la -{campaign.maxDiscount}%
                </span>
                <span className="deal-count flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                  {running && <span className="deal-badge">ACUM</span>}
                  <span>
                    <span className="deal-prefix">{running ? 'mai sunt ' : 'incepe '}</span>
                    {running ? '' : 'in '}
                    {span((running ? end : start) - now)}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
