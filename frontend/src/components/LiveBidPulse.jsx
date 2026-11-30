import { useEffect, useRef, useState } from 'react'
import { formatPrice, parseDate } from '../api.js'
import { useNow } from './Countdown.jsx'

// Item page, next to the current price: a ring that empties during the last 5 minutes (red in the last minute) and
// a "+50 RON · ana" chip that flies up on every new bid, with a ping around the ring. `bid` = { amount, username, at }.
export function UrgencyRing({ endTime, active }) {
  const now = useNow()
  if (!active) return null
  const left = parseDate(endTime).getTime() - now
  if (left <= 0 || left > 5 * 60 * 1000) return null
  const share = left / (5 * 60 * 1000)
  const critical = left < 60 * 1000
  const seconds = Math.ceil(left / 1000)
  const r = 26
  const length = 2 * Math.PI * r
  return (
    <div className="relative h-16 w-16 shrink-0" role="timer" aria-label={`${seconds} secunde ramase`}>
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-slate-200" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - share)}
          className={`transition-[stroke-dashoffset] duration-1000 ease-linear ${critical ? 'stroke-rose-500' : 'stroke-amber-500'}`}
        />
      </svg>
      <span className={`absolute inset-0 grid place-items-center text-xs font-black tabular-nums ${critical ? 'text-rose-700' : 'text-amber-700'}`}>
        {seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : `${seconds}s`}
      </span>
    </div>
  )
}

// The chip above the price; remounts (key) for every bid so the animation plays again
export function BidChip({ bid, previous }) {
  const [shown, setShown] = useState(null)
  const last = useRef(null)
  useEffect(() => {
    if (!bid || bid.at === last.current) return
    last.current = bid.at
    setShown({ ...bid, step: previous != null ? Number(bid.amount) - Number(previous) : null })
    const id = setTimeout(() => setShown(null), 2300)
    return () => clearTimeout(id)
  }, [bid]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown) return null
  return (
    <span
      key={shown.at}
      className="stay-dark pointer-events-none absolute -top-3 left-6 z-10 animate-bid-chip rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 px-3 py-1 text-xs font-bold whitespace-nowrap text-white shadow-lg shadow-emerald-500/30"
    >
      {shown.step > 0 ? `+${formatPrice(shown.step)}` : formatPrice(shown.amount)} · {shown.username}
    </span>
  )
}

// A red glow that breathes around the price card in the last minute
export function HeatGlow({ endTime }) {
  const now = useNow()
  const left = parseDate(endTime).getTime() - now
  if (left <= 0 || left > 60 * 1000) return null
  return <span aria-hidden="true" className="pointer-events-none absolute inset-0 animate-heat rounded-[inherit]" />
}
