import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router'
import { api, formatPrice, parseDate, timeAgo } from '../api.js'
import { themeOf, useCampaigns } from '../campaigns.js'
import { useNow } from './Countdown.jsx'
import { Icon } from './icons.jsx'
import { useAuctionEvents } from '../events.jsx'
import { throttle } from '../throttle.js'

// The empty margins of wide screens (chosen by the owner on 2026-11-30 from six demos), all from real activity:
//   left, top     NeonSign      - a flickering "LIVE" sign, a neon gavel that strikes on every bid, an LED
//                                 display with the last amount ("VANDUT" lights up when an auction is won)
//   left, bottom  BidTape       - the latest bids sliding in like a stock-exchange tape
//   right, top    DealCalendar  - the seasonal discount campaigns on a vertical line: the running one pulses
//                                 with the time left, the next ones count down to their start (redesigned
//                                 by the owner on 2026-12-01, variant 2 of 4)
//   right, bottom BidNetwork    - items and bidders as a network; every bid sends a pulse from the bidder to
//                                 the item, which grows (click an item to open it)
// Wide screens (>= 1500 px, where the margins are empty) show the three panels; every smaller screen (laptops,
// tablets, phones) gets LiveDock instead: a floating LIVE button with the gavel and the last amount, which opens the
// same sign, tape and network in a drawer (a bottom sheet on phones).
export default function MarginPanels() {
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
  // Both columns are two equal halves; the bottom ones stop above the Feedback button (left) and match it (right)
  return (
    <>
      <LiveDock bids={bids} last={last} />
      <div aria-hidden="true" className="margin-panels hidden min-[1500px]:block">
        {live && (
          <>
            <div className="margin-panel stay-dark left-4 top-24 bottom-[calc(50%+0.5rem)]">
              <NeonSign bids={bids} last={last} />
            </div>
            <div className="margin-panel stay-dark left-4 top-[calc(50%+0.5rem)] bottom-[4.5rem]">
              <BidTape bids={bids} last={last} />
            </div>
          </>
        )}
        <div className="margin-panel stay-dark right-4 top-24 bottom-[calc(50%+0.5rem)]">
          <DealCalendar />
        </div>
        {live && (
          <div className="margin-panel stay-dark right-4 top-[calc(50%+0.5rem)] bottom-[4.5rem]">
            <BidNetwork bids={bids} last={last} compact />
          </div>
        )}
      </div>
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
                  ['network', 'Reteaua'],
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
                {tab === 'network' && <BidNetwork bids={bids} last={last} />}
                {tab === 'deals' && <DealCalendar focusable />}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ---------- 6. Neon sign ----------

function NeonSign({ bids, last }) {
  const gavel = useRef(null)
  const sparks = useRef(null)
  const [shown, setShown] = useState(Number(bids[0]?.amount ?? 0))
  const [sold, setSold] = useState(false)
  const caption = last?.type === 'bid' ? `${last.username}` : bids[0]?.bidder?.username

  useEffect(() => {
    if (!last) return
    if (last.type === 'closed') {
      setSold(true)
      const id = setTimeout(() => setSold(false), 3500)
      return () => clearTimeout(id)
    }
    // the gavel strikes, sparks fly, the LED counts up to the new amount
    gavel.current?.classList.remove('neon-strike')
    void gavel.current?.getBoundingClientRect()
    gavel.current?.classList.add('neon-strike')
    const timer = setTimeout(() => {
      for (let i = 0; i < 10; i++) {
        const spark = document.createElement('span')
        spark.className = 'neon-spark'
        sparks.current?.appendChild(spark)
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2
        spark
          .animate(
            [
              { transform: `rotate(${angle + Math.PI / 2}rad) translateY(0)`, opacity: 1 },
              { transform: `rotate(${angle + Math.PI / 2}rad) translateY(-${26 + Math.random() * 26}px)`, opacity: 0 },
            ],
            { duration: 450, easing: 'ease-out' },
          )
          .finished.then(() => spark.remove())
      }
    }, 200)
    const from = shown
    const to = Number(last.amount)
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - start) / 700)
      setShown(Math.round(from + (to - from) * t))
      if (t < 1) frame = requestAnimationFrame(tick)
    })
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  }, [last]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-3 text-center">
      <div className={`neon-sign ${sold ? 'neon-sold' : ''}`}>{sold ? 'VANDUT' : 'LIVE'}</div>
      <div ref={sparks} className="relative">
        <svg ref={gavel} viewBox="0 0 512 512" className="neon-gavel h-20 w-20">
          <g fill="none" strokeLinecap="round">
            <g transform="rotate(45 300 190)">
              <rect x="205" y="138" width="190" height="104" rx="22" stroke="#22d3ee" strokeWidth="18" />
              <path d="M245 140v100M355 140v100" stroke="#fbbf24" strokeWidth="12" />
            </g>
            <path d="M258 232 140 350" stroke="#e879f9" strokeWidth="24" />
            <rect x="250" y="362" width="170" height="46" rx="20" stroke="#a78bfa" strokeWidth="18" />
          </g>
        </svg>
      </div>
      <div className="neon-led">{shown.toLocaleString('ro-RO')} RON</div>
      <p className="max-w-full truncate text-[11px] text-indigo-200">ultima oferta · {caption}</p>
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
        {bids.slice(0, 12).map((bid, i) => {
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

// ---------- 5. Bid network ----------

// The half-height margin panel shows fewer nodes, so the item labels don't overlap
const LIMITS = { full: [7, 10], compact: [5, 8] }

function BidNetwork({ bids, last, compact = false }) {
  const [itemLimit, userLimit] = compact ? LIMITS.compact : LIMITS.full
  const holder = useRef(null)
  const graph = useRef({ items: [], users: [], edges: [], pulses: [] })
  const navigate = useNavigate()

  // Build the graph from the recent bids (keeps the positions of nodes that already exist)
  useEffect(() => {
    const g = graph.current
    const items = []
    const users = []
    const edges = []
    for (const bid of bids) {
      const itemId = bid.item?.id
      const username = bid.bidder?.username
      if (!itemId || !username) continue
      let item = items.find((n) => n.id === itemId)
      if (!item && items.length < itemLimit) {
        item = g.items.find((n) => n.id === itemId) ?? { id: itemId, name: bid.item.name, x: null, y: null, glow: 0, amount: null }
        item.count = 0
        items.push(item)
      }
      if (!item) continue
      item.count += 1
      let user = users.find((n) => n.name === username)
      if (!user && users.length < userLimit) {
        user = g.users.find((n) => n.name === username) ?? { name: username, x: null, y: null, vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10 }
        users.push(user)
      }
      if (user && !edges.some((e) => e.item === item && e.user === user)) edges.push({ item, user })
    }
    g.items = items
    g.users = users
    g.edges = edges
    g.placed = false
  }, [bids, itemLimit, userLimit])

  // A live bid: a pulse from the bidder to the item
  useEffect(() => {
    if (last?.type !== 'bid') return
    const g = graph.current
    const item = g.items.find((n) => n.id === last.itemId)
    const user = g.users.find((n) => n.name === last.username)
    if (item && user) g.pulses.push({ item, user, t: 0, amount: last.amount })
  }, [last])

  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.className = 'absolute inset-0 h-full w-full'
    holder.current.appendChild(canvas)
    const ctx = canvas.getContext('2d')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 0
    let height = 0
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = width * ratio
      canvas.height = height * ratio
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      graph.current.placed = false
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    const place = () => {
      const g = graph.current
      const [top, room] = compact ? [30, 74] : [60, 110]
      const gap = (height - room) / Math.max(1, g.items.length - 1)
      g.items.forEach((n, i) => {
        n.tx = width * (i % 2 ? 0.66 : 0.34)
        n.ty = top + i * gap
        if (n.x == null) {
          n.x = n.tx
          n.y = n.ty
        }
      })
      g.users.forEach((n) => {
        if (n.x == null) {
          n.x = 12 + Math.random() * (width - 24)
          n.y = 30 + Math.random() * (height - 60)
        }
      })
      g.placed = true
    }

    const onClick = (event) => {
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      const hit = graph.current.items.find((n) => (n.x - x) ** 2 + (n.y - y) ** 2 < 18 ** 2)
      if (hit) navigate(`/items/${hit.id}`)
    }
    const onMove = (event) => {
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      canvas.style.cursor = graph.current.items.some((n) => (n.x - x) ** 2 + (n.y - y) ** 2 < 18 ** 2) ? 'pointer' : ''
    }
    canvas.addEventListener('click', onClick)
    canvas.addEventListener('pointermove', onMove)

    let lastTime = performance.now()
    let frame
    const draw = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000)
      lastTime = now
      const g = graph.current
      if (!g.placed) place()
      ctx.clearRect(0, 0, width, height)

      for (const n of g.items) {
        n.x += (n.tx - n.x) * 0.05
        n.y += (n.ty - n.y) * 0.05
      }
      if (!reduced) {
        for (const u of g.users) {
          u.x += u.vx * dt
          u.y += u.vy * dt
          if (u.x < 10 || u.x > width - 10) u.vx *= -1
          if (u.y < 20 || u.y > height - 20) u.vy *= -1
        }
      }

      ctx.lineWidth = 1
      for (const e of g.edges) {
        ctx.strokeStyle = 'rgba(139,92,246,0.28)'
        ctx.beginPath()
        ctx.moveTo(e.user.x, e.user.y)
        ctx.lineTo(e.item.x, e.item.y)
        ctx.stroke()
      }

      for (let i = g.pulses.length - 1; i >= 0; i--) {
        const p = g.pulses[i]
        p.t += dt * (reduced ? 10 : 1.1)
        const x = p.user.x + (p.item.x - p.user.x) * Math.min(1, p.t)
        const y = p.user.y + (p.item.y - p.user.y) * Math.min(1, p.t)
        const halo = ctx.createRadialGradient(x, y, 0, x, y, 10)
        halo.addColorStop(0, 'rgba(34,211,238,1)')
        halo.addColorStop(1, 'rgba(34,211,238,0)')
        ctx.fillStyle = halo
        ctx.beginPath()
        ctx.arc(x, y, 10, 0, Math.PI * 2)
        ctx.fill()
        if (p.t >= 1) {
          p.item.glow = 1
          p.item.amount = p.amount
          g.pulses.splice(i, 1)
        }
      }

      for (const u of g.users) {
        ctx.fillStyle = '#a5b4fc'
        ctx.beginPath()
        ctx.arc(u.x, u.y, 2.6, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.textAlign = 'center'
      for (const n of g.items) {
        n.glow = Math.max(0, n.glow - dt * 0.6)
        const r = 4 + Math.min(10, n.count * 1.2)
        ctx.fillStyle = `rgba(217,70,239,${0.22 + n.glow * 0.5})`
        ctx.beginPath()
        ctx.arc(n.x, n.y, r + 7 + n.glow * 8, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#f0abfc'
        ctx.beginPath()
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.font = '11px system-ui, sans-serif'
        ctx.fillStyle = `rgba(231,229,255,${0.6 + n.glow * 0.4})`
        ctx.fillText(n.name.length > 18 ? `${n.name.slice(0, 17)}…` : n.name, n.x, n.y + r + 14)
        if (n.glow > 0.05 && n.amount) {
          ctx.font = 'bold 12px system-ui, sans-serif'
          ctx.fillStyle = `rgba(52,211,153,${n.glow})`
          ctx.fillText(`+${Number(n.amount).toLocaleString('ro-RO')}`, n.x, n.y - r - 9)
        }
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('click', onClick)
      canvas.removeEventListener('pointermove', onMove)
      canvas.remove()
    }
  }, [navigate, compact])

  return (
    <div className="flex h-full flex-col">
      <p className="px-3 pt-3 text-[11px] font-bold tracking-widest text-indigo-200 uppercase">Reteaua licitatiilor</p>
      <p className="px-3 text-[10px] text-slate-400">ofertanti → obiecte, live</p>
      <div ref={holder} className="relative min-h-0 flex-1" />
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
  const list = (campaigns ?? []).filter((c) => c.state !== 'ENDED' && parseDate(c.endsAt).getTime() > now).slice(0, 6)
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
