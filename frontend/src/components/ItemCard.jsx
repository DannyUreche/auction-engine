import { Link, useNavigate } from 'react-router'
import { dutchPrice, formatPrice } from '../api.js'
import { findCategory, useCategories } from '../categories.js'
import { WatchButton } from '../watchlist.jsx'
import { CategoryIcon, Icon } from './icons.jsx'
import Countdown, { useNow } from './Countdown.jsx'
import { SwipePhotos } from './ItemImage.jsx'
import { CompareToggle } from './CompareTray.jsx'
import { useT } from '../i18n.jsx'
import RollingPrice from './RollingPrice.jsx'
import { transitionClick } from '../viewTransition.js'
import { themeOf, useDeals } from '../campaigns.js'
import { reducedMotion } from '../perf.js'

const tiltAllowed = () =>
  typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches && !reducedMotion()

// Cardul unui obiect din liste (pagina principala, contul meu, profil).
// index: pozitia in lista - cardurile apar pe rand, cu o mica intarziere intre ele
// priceNote: an optional line under the price, e.g. "≈ 105 EUR" on the search page
export default function ItemCard({ item, extra, index = 0, priceNote }) {
  const t = useT()
  const hasBids = Number(item.currentPrice) > Number(item.startPrice)
  const category = findCategory(useCategories(), item.category)
  const navigate = useNavigate()
  const deal = useDeals().get(item.id)

  // Cardul e deja un link (catre obiect), iar link-urile nu pot fi unul in altul:
  // numele vanzatorului deschide profilul lui din cod
  function openSeller(event) {
    event.preventDefault()
    event.stopPropagation()
    navigate(`/users/${encodeURIComponent(item.seller.username)}`)
  }

  // Holographic 3D tilt (mouse only, off with reduced motion): the card leans towards the cursor (max ~9 degrees),
  // the photo shifts the other way (depth), and the spotlight, glare and rainbow sheen follow the cursor (CSS vars)
  function handleMouseMove(event) {
    if (!tiltAllowed()) return
    const card = event.currentTarget
    const rect = card.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    card.classList.add('tilting')
    card.style.setProperty('--x', `${event.clientX - rect.left}px`)
    card.style.setProperty('--y', `${event.clientY - rect.top}px`)
    card.style.setProperty('--hx', `${x * 100}%`)
    card.style.setProperty('--hy', `${y * 100}%`)
    card.style.setProperty('--ry', `${(x - 0.5) * 18}deg`)
    card.style.setProperty('--rx', `${(0.5 - y) * 14}deg`)
    card.style.setProperty('--tx', `${(0.5 - x) * 14}px`)
    card.style.setProperty('--ty', `${(0.5 - y) * 10}px`)
  }

  function handleMouseLeave(event) {
    const card = event.currentTarget
    card.classList.remove('tilting')
    for (const name of ['--rx', '--ry', '--tx', '--ty']) card.style.removeProperty(name)
  }

  return (
    <Link
      to={`/items/${item.id}`}
      // The photo and the name fly into their place on the item page (View Transitions); the page shows the card's
      // data at once (state.preview) so there is something to fly to, then loads the rest
      onClick={transitionClick(navigate, `/items/${item.id}`, { state: { preview: item } }, (event) => [
        [event.currentTarget.querySelector('.tilt-photo'), 'vt-photo'],
        [event.currentTarget.querySelector('[data-vt-title]'), 'vt-title'],
      ])}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ animationDelay: `${Math.min(index, 11) * 60}ms` }}
      className="neon-card tilt-card group relative flex animate-fade-up flex-col overflow-hidden rounded-2xl bg-white/90 shadow-sm ring-1 ring-slate-200/80 transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-500/10 hover:ring-indigo-300"
    >
      <div className="spotlight pointer-events-none absolute inset-0 z-10 opacity-0 transition duration-300 group-hover:opacity-100" />
      <div aria-hidden="true" className="tilt-holo pointer-events-none absolute inset-0 z-10" />
      <div aria-hidden="true" className="tilt-glare pointer-events-none absolute inset-0 z-10" />

      <div className="relative overflow-hidden">
        <SwipePhotos item={item} className="tilt-photo" />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/25 to-transparent" />
        <div className="absolute top-3 left-3 z-20 flex gap-2">
          <WatchButton item={item} />
          <CompareToggle item={item} />
        </div>
        <div className="absolute top-3 right-3 rounded-full shadow-sm">
          <Countdown endTime={item.endTime} active={item.active} startTime={item.startTime} />
        </div>
        {item.auctionType === 'DUTCH' && item.active && (
          <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 px-2.5 py-0.5 text-xs font-semibold text-white shadow-md">
            <Icon name="trendDown" size={13} mono /> {t('Olandeza · pretul scade')}
          </div>
        )}
        {item.buyNowAvailable && item.auctionType !== 'DUTCH' && deal && (
          <div
            className={`absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-gradient-to-r px-2.5 py-0.5 text-xs font-semibold shadow-md ${themeOf(deal.theme).badge}`}
            title={`${deal.campaign}: ${t('Cumpara acum')} ${formatPrice(item.buyNowPrice)} in loc de ${formatPrice(deal.originalBuyNow)}`}
          >
            <Icon name={themeOf(deal.theme).icon} size={13} mono /> -{deal.discountPercent}% · {formatPrice(item.buyNowPrice)}
            <s className="font-normal opacity-80">{formatPrice(deal.originalBuyNow)}</s>
          </div>
        )}
        {item.buyNowAvailable && item.auctionType !== 'DUTCH' && !deal && (
          <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-2.5 py-0.5 text-xs font-semibold text-white shadow-md">
            <Icon name="bolt" size={13} mono /> {t('Cumpara acum')} {formatPrice(item.buyNowPrice)}
          </div>
        )}
        {item.imageUrls?.length > 1 && (
          <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur">
            <Icon name="camera" size={13} mono /> {item.imageUrls.length}
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
          <CategoryIcon category={category} size={15} /> {t(category.label)}
          {item.county && (
            <span className="ml-auto flex min-w-0 items-center gap-1">
              <Icon name="pin" size={14} /> <span className="truncate">{item.county}</span>
            </span>
          )}
        </p>
        <h3 data-vt-title className="mt-0.5 line-clamp-1 font-semibold text-slate-900 transition group-hover:text-indigo-600">{item.name}</h3>
        <p className="mt-1 line-clamp-2 min-h-10 text-sm text-slate-500">{item.description || t('Fara descriere')}</p>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-1 border-t border-slate-100 pt-3">
          <div>
            <p className="text-xs font-medium tracking-wide text-slate-400 uppercase">
              {t(item.active ? (hasBids ? 'Oferta curenta' : 'Pret de pornire') : 'Pret final')}
            </p>
            {/* key = pretul: la o oferta noua elementul se recreeaza si animatia porneste din nou */}
            <p className="text-lg font-bold text-slate-900">
              {item.active && item.auctionType === 'DUTCH' ? <DutchPrice item={item} /> : <RollingPrice value={item.currentPrice} />}
            </p>
            {priceNote && <p className="text-xs font-semibold text-slate-600">{priceNote}</p>}
          </div>
          <p className="min-w-0 truncate text-xs text-slate-500">
            {t('de')}{' '}
            <span role="link" onClick={openSeller} className="relative z-20 font-medium hover:text-indigo-600 hover:underline">
              {item.seller?.username}
            </span>
          </p>
        </div>

        {extra && <div className="mt-3">{extra}</div>}
      </div>
    </Link>
  )
}

// A Dutch price drops every minute: worked out here from its start (the server's formula), so a list loaded a while
// ago, or answered from the server's search cache, still shows the price of this minute
function DutchPrice({ item }) {
  const now = useNow()
  return <RollingPrice value={dutchPrice(item, now)} />
}
