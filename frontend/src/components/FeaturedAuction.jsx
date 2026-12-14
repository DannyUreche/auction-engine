import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, formatPrice, parseDate } from '../api.js'
import { launchConfetti } from '../confetti.js'
import { useAuctionEvents } from '../events.jsx'
import { changeListings } from '../liveListings.js'
import { pageWatched } from '../pollVisible.js'
import { throttle } from '../throttle.js'
import { useT } from '../i18n.jsx'
import { useNow } from './Countdown.jsx'
import { Icon } from './icons.jsx'
import { SwipePhotos } from './ItemImage.jsx'

// "Licitatia saptamanii": the highlighted auction on the home page - a compact dark strip with slow spotlights,
// the photo in a golden frame, the price, a small flip clock and a call to action. Updates live; when it sells,
// confetti and a "VANDUT" stamp, then the next featured auction takes its place.
export default function FeaturedAuction() {
  const t = useT()
  const [featured, setFeatured] = useState(null)
  const [sold, setSold] = useState(null) // { username, amount } shown for a few seconds after it closes

  const load = useCallback(
    () =>
      api('/items/featured', { auth: false })
        .then((data) => setFeatured(data || null))
        .catch(() => {}),
    [],
  )

  useEffect(() => {
    load()
  }, [load])

  // A bid shows its price and end at once; the bid count and the top bidders come with one reload at most every 5 s,
  // only while someone looks at the page (a Dutch price drop needs none). It was one request per bid and open tab.
  const [reload] = useState(() => throttle(() => (pageWatched() ? load() : undefined), 5000))
  useAuctionEvents((event) => {
    if (!featured || event.itemId !== featured.item.id) return
    if (event.type === 'closed') {
      setSold({ username: event.username, amount: event.amount })
      launchConfetti()
      setTimeout(() => {
        setSold(null)
        load()
      }, 8000)
    } else if (event.type === 'deleted') {
      load()
    } else if (event.type === 'bid' || event.type === 'update') {
      setFeatured((current) => {
        const [item] = changeListings([current.item], event)
        return { ...current, item, bids: current.bids + (event.type === 'bid' ? 1 : 0) }
      })
      if (event.type === 'bid') reload()
    }
  })

  if (!featured) return null
  const { item, leaderboard, bids, watchers, chosenByAdmin } = featured
  const leader = leaderboard[0]?.username

  // A compact strip (owner, 2026-12-12: "about a third of the size"): small framed photo, the title, the price,
  // a small flip clock and the call to action; the spotlights stay behind it
  return (
    <section data-motion className="stay-dark relative mt-8 defer-render overflow-hidden rounded-2xl bg-slate-950 text-white shadow-xl shadow-indigo-950/30 ring-1 ring-white/10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="featured-beam absolute -top-1/2 left-1/4 h-[200%] w-24 bg-gradient-to-b from-amber-200/20 via-amber-100/5 to-transparent blur-2xl" />
        <div className="featured-beam absolute -top-1/2 left-2/3 h-[200%] w-20 bg-gradient-to-b from-fuchsia-300/15 via-fuchsia-200/5 to-transparent blur-2xl [animation-delay:-6s]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgb(255_255_255/0.07)_1px,transparent_0)] bg-[size:22px_22px]" />
      </div>

      <div className="relative flex items-center gap-3 p-3 sm:gap-5 sm:p-4">
        {/* Photo in a thin golden frame */}
        <Link to={`/items/${item.id}`} aria-label={item.name} className="group relative block w-24 shrink-0 sm:w-32">
          <div className="absolute -inset-0.5 rounded-xl bg-gradient-to-br from-amber-300 via-amber-500 to-orange-600 opacity-80 blur-[2px] transition group-hover:opacity-100" />
          <div className="relative overflow-hidden rounded-xl ring-1 ring-amber-200/40">
            <SwipePhotos item={item} aspect="aspect-square" className="transition duration-700 group-hover:scale-105" />
          </div>
          {sold && (
            <div className="absolute inset-0 grid place-items-center rounded-xl bg-slate-950/60">
              <span className="animate-stamp rounded-lg border-2 border-rose-400 px-2 py-0.5 text-sm font-black tracking-widest text-rose-300">
                {t('VANDUT!')}
              </span>
            </div>
          )}
        </Link>

        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-black tracking-wider text-amber-300 uppercase">
            <span className="featured-ribbon inline-flex items-center gap-1">
              <Icon name="trophy" size={13} mono /> {t('Licitatia saptamanii')}
            </span>
            <span className="font-semibold tracking-normal text-amber-100/70 normal-case max-sm:hidden">
              · {chosenByAdmin ? t('Aleasa de echipa') : t('Cea mai urmarita')}
            </span>
          </p>
          <h2 className="mt-0.5 line-clamp-2 text-[15px] leading-snug font-bold sm:text-lg">
            <Link to={`/items/${item.id}`} className="hover:underline">
              {item.name}
            </Link>
          </h2>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span key={item.currentPrice} className="origin-left animate-price-flash bg-gradient-to-r from-amber-200 via-amber-300 to-orange-300 bg-clip-text text-xl font-black tracking-tight text-transparent">
              {formatPrice(sold?.amount ?? item.currentPrice)}
            </span>
            <span className="text-xs text-white/60">
              <b className="text-white">{bids}</b> {bids === 1 ? t('oferta') : t('oferte')} · <b className="text-white">{watchers}</b> {t('urmaritori')}
              {leader && !sold && (
                <>
                  {' · '}
                  {t('conduce')} <b className="text-white">{leader}</b>
                </>
              )}
            </span>
          </div>
          {sold ? (
            <p className="mt-1.5 text-xs font-semibold text-emerald-300">
              {sold.username ? t('Castigata de {u}!', { u: sold.username }) : t('Licitatia s-a incheiat.')}
            </p>
          ) : (
            <FlipCountdown endTime={item.endTime} />
          )}
        </div>

        <Link
          to={`/items/${item.id}`}
          className="hidden shrink-0 items-center gap-1.5 self-center rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 px-4 py-2 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/30 transition hover:-translate-y-0.5 sm:inline-flex"
        >
          <Icon name="gavel" size={16} mono /> {t('Liciteaza acum')}
        </Link>
      </div>
    </section>
  )
}

// Flip clock: each digit pair turns over when it changes
function FlipCountdown({ endTime }) {
  const t = useT()
  const now = useNow()
  const left = Math.max(0, Math.floor((parseDate(endTime).getTime() - now) / 1000))
  const parts = [
    [t('zile'), Math.floor(left / 86400)],
    [t('ore'), Math.floor((left % 86400) / 3600)],
    [t('min'), Math.floor((left % 3600) / 60)],
    [t('sec'), left % 60],
  ]
  return (
    <div className="mt-1.5 flex gap-1.5" role="timer" aria-label={t('Timp ramas')}>
      {parts.map(([label, value]) => (
        <div key={label} className="text-center">
          <div className="relative h-7 w-8 [perspective:300px]">
            <div className="absolute inset-0 rounded-md bg-gradient-to-b from-slate-800 to-slate-900 shadow-lg ring-1 ring-white/10" />
            <div className="absolute inset-x-0 top-1/2 h-px bg-black/50" />
            <span key={value} className="flip-digit absolute inset-0 grid place-items-center text-sm font-black tabular-nums">
              {String(value).padStart(2, '0')}
            </span>
          </div>
          <p className="mt-0.5 text-[9px] font-semibold tracking-wider text-white/50 uppercase">{label}</p>
        </div>
      ))}
    </div>
  )
}
