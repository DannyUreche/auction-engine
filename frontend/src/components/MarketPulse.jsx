import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api, formatPrice, timeAgo } from '../api.js'
import { useAuth } from '../auth.jsx'
import { findCategory, useCategories } from '../categories.js'
import { useLiveBids } from '../hero/useLiveBids.js'
import { CategoryIcon, Icon } from './icons.jsx'

// Home page "stock exchange": a strip that scrolls through the latest real bids (pauses on hover) and four tiles
// for the busiest categories with a 12-week sparkline of sales; a tile flashes when a live bid lands in it.
export default function MarketPulse() {
  // the category charts and the market statistics page are only for admins (owner, 2026-12-12); everyone sees the
  // strip of live bids
  const admin = useAuth().user?.admin
  const categories = useCategories()
  const [market, setMarket] = useState(null)
  const [flash, setFlash] = useState(null) // { category, at }
  const bids = useLiveBids()
  const lastBid = useRef(null)

  useEffect(() => {
    if (!admin) return setMarket(null)
    api('/market', { auth: false })
      .then(setMarket)
      .catch(() => setMarket(null))
  }, [admin])

  // A new bid at the top of the list: flash its category's tile
  useEffect(() => {
    const top = bids[0]
    if (!top || top.id === lastBid.current) return
    if (lastBid.current != null) setFlash({ category: top.item?.category, at: Date.now() })
    lastBid.current = top.id
  }, [bids])

  const tiles = useMemo(() => {
    if (!market || !admin) return []
    return [...market.categories]
      .sort((a, b) => b.active + b.sold * 3 - (a.active + a.sold * 3))
      .slice(0, 4)
      .map((c) => {
        const weeks = market.trend.filter((t) => t.category === c.category)
        const sold = weeks.map((w) => w.sold)
        // The current week has just started: compare the last complete week with the one before it
        const last = sold.at(-2) ?? 0
        const before = sold.at(-3) ?? 0
        return { ...c, weeks: sold, change: before ? Math.round(((last - before) / before) * 100) : null }
      })
  }, [market, admin])

  if (bids.length === 0 && tiles.length === 0) return null
  const strip = bids.length ? [...bids, ...bids] : []

  return (
    <section data-motion className="mt-8" aria-label="Pulsul pietei">
      {strip.length > 0 && (
        <div className="market-strip relative overflow-hidden rounded-2xl bg-white/85 py-2.5 shadow-sm ring-1 ring-slate-200/80">
          <div className="market-track flex w-max gap-8 px-4">
            {strip.map((bid, i) => (
              <Link
                key={`${bid.id}-${i}`}
                to={`/items/${bid.item?.id}`}
                aria-hidden={i >= bids.length}
                tabIndex={i >= bids.length ? -1 : undefined}
                className="flex items-center gap-2 text-sm whitespace-nowrap text-slate-700 hover:text-indigo-700"
              >
                <span className="font-bold text-emerald-600">▲</span>
                <span className="max-w-56 truncate font-medium">{bid.item?.name}</span>
                <span className="font-bold text-slate-900 tabular-nums">{formatPrice(bid.amount)}</span>
                <span className="text-xs text-slate-500">
                  {bid.bidder?.username} · {timeAgo(bid.createdAt, Date.now())}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {tiles.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map((tile) => {
            const category = findCategory(categories, tile.category)
            const flashing = flash?.category === tile.category
            return (
              <Link
                key={tile.category}
                to={`/?cat=${tile.category}`}
                className={`relative overflow-hidden rounded-2xl bg-white/85 p-4 shadow-sm ring-1 transition hover:-translate-y-0.5 hover:ring-indigo-300 ${
                  flashing ? 'ring-emerald-400' : 'ring-slate-200/80'
                }`}
              >
                {flashing && <span key={flash.at} aria-hidden="true" className="market-flash pointer-events-none absolute inset-0" />}
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <CategoryIcon category={category} size={16} /> {category.label}
                </p>
                <p className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black text-slate-900 tabular-nums">{tile.active}</span>
                  <span className="text-xs text-slate-600">active</span>
                  {tile.change != null && (
                    <span className={`ml-auto text-xs font-bold ${tile.change >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {tile.change >= 0 ? '▲' : '▼'} {Math.abs(tile.change)}%
                    </span>
                  )}
                </p>
                <Sparkline values={tile.weeks} up={(tile.change ?? 0) >= 0} />
                <p className="text-[11px] text-slate-600">
                  vanzari, 12 saptamani · median {tile.medianPrice ? formatPrice(tile.medianPrice) : '-'}
                </p>
              </Link>
            )
          })}
        </div>
      )}
      {admin && (
        <p className="mt-2 text-right text-xs">
          <Link to="/piata" className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline">
            <Icon name="chart" size={14} /> Piata in cifre →
          </Link>
        </p>
      )}
    </section>
  )
}

function Sparkline({ values, up }) {
  if (values.length < 2) return <div className="h-10" />
  const max = Math.max(1, ...values)
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${38 - (v / max) * 32}`).join(' ')
  const color = up ? 'var(--color-emerald-500)' : 'var(--color-rose-500)'
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="my-1 h-10 w-full" aria-hidden="true">
      <polygon points={`0,40 ${points} 100,40`} fill={color} opacity="0.15" />
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" className="sparkline-draw" />
    </svg>
  )
}
