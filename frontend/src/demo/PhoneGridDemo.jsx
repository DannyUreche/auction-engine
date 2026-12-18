// Demo of a two-per-row listing grid for phones (owner 2026-12-18), on real listings and without touching the real
// pages: /demo/grila-telefon?v=1 (compact card) or v=2 (minimal card). On a computer the grid is drawn inside a
// phone-sized frame whose width can be switched (360 / 390 / 430 px); on a phone it fills the screen.
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, formatPrice } from '../api.js'
import ItemImage from '../components/ItemImage.jsx'
import Countdown from '../components/Countdown.jsx'
import { Icon } from '../components/icons.jsx'
import { Loading } from '../components/ui.jsx'
import { WatchButton } from '../watchlist.jsx'
import { useT } from '../i18n.jsx'

const VARIANTS = [
  { id: '1', label: 'Compact', text: 'Poza, titlu pe doua randuri, pret, timp ramas si judet' },
  { id: '2', label: 'Minimal', text: 'Poza mare, pretul primul, titlul mic dedesubt' },
]
const WIDTHS = [360, 390, 430]

export default function PhoneGridDemo() {
  const t = useT()
  const [params, setParams] = useSearchParams()
  const variant = params.get('v') === '2' ? '2' : '1'
  const [width, setWidth] = useState(390)
  const [items, setItems] = useState(null)
  const [failure, setFailure] = useState('')

  useEffect(() => {
    api('/items/search?size=24&sort=ending')
      .then((data) => setItems(data.items ?? []))
      .catch((err) => setFailure(err.message))
  }, [])

  const Card = variant === '2' ? MinimalCard : CompactCard

  return (
    <div className="mx-auto max-w-5xl px-3 py-6 sm:px-6">
      <div className="rounded-2xl bg-white/90 p-4 ring-1 ring-slate-200">
        <p className="text-xs font-semibold tracking-wide text-indigo-700 uppercase">{t('Demo')}</p>
        <h1 className="mt-1 text-xl font-bold text-slate-900">{t('Doua anunturi pe rand pe telefon')}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {t('Anunturi reale, aranjate cate doua pe rand. Paginile site-ului nu sunt schimbate inca.')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t('Varianta')}>
          {VARIANTS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={variant === v.id}
              onClick={() => setParams({ v: v.id }, { replace: true })}
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition ${
                variant === v.id ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
              }`}
            >
              {v.id}. {t(v.label)}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-slate-600">{t(VARIANTS.find((v) => v.id === variant).text)}</p>
        <div className="mt-3 hidden items-center gap-2 sm:flex">
          <span className="text-sm text-slate-600">{t('Latimea telefonului')}:</span>
          {WIDTHS.map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={width === w}
              onClick={() => setWidth(w)}
              className={`rounded-lg px-2.5 py-1 text-sm font-medium ring-1 ${
                width === w ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-700 ring-slate-300'
              }`}
            >
              {w} px
            </button>
          ))}
        </div>
      </div>

      {failure && <p className="mt-4 text-sm font-medium text-red-600">{failure}</p>}
      {!items && !failure && <Loading />}
      {items && (
        // On a computer: a phone-sized frame; on a phone (< sm) the frame disappears and the grid fills the screen
        <div className="mt-6 sm:flex sm:justify-center">
          <div
            className="sm:max-h-[780px] sm:overflow-y-auto sm:rounded-[2rem] sm:bg-slate-50 sm:p-3 sm:shadow-2xl sm:ring-8 sm:ring-slate-800"
            style={{ '--phone': `${width}px` }}
          >
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-4 sm:w-[var(--phone)]">
              {items.map((item) => (
                <Card key={item.id} item={item} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Variant 1: a smaller version of today's card - photo with the heart and the time left, two-line title, price, county
function CompactCard({ item }) {
  const t = useT()
  const hasBids = Number(item.currentPrice) > Number(item.startPrice)
  return (
    <Link to={`/items/${item.id}`} className="group flex min-w-0 flex-col overflow-hidden rounded-xl bg-white/90 shadow-sm ring-1 ring-slate-200/80">
      <div className="relative">
        <ItemImage item={item} className="aspect-[4/5] w-full object-cover" sizes="50vw" />
        <div className="absolute top-1.5 left-1.5 z-10 origin-top-left scale-90">
          <WatchButton item={item} />
        </div>
        <div className="absolute bottom-1.5 left-1.5 origin-bottom-left scale-90">
          <Countdown endTime={item.endTime} active={item.active} startTime={item.startTime} />
        </div>
      </div>
      <div className="flex flex-1 flex-col p-2">
        <h3 className="line-clamp-2 text-[13px] leading-snug font-semibold text-slate-900">{item.name}</h3>
        <p className="mt-auto pt-1 text-base font-bold text-slate-900">{formatPrice(item.currentPrice)}</p>
        <p className="truncate text-[11px] text-slate-500">
          {item.buyNowAvailable && item.auctionType !== 'DUTCH'
            ? `${t('Cumpara acum')} ${formatPrice(item.buyNowPrice)}`
            : t(hasBids ? 'Oferta curenta' : 'Pret de pornire')}
        </p>
        {item.county && (
          <p className="mt-0.5 flex min-w-0 items-center gap-0.5 text-[11px] text-slate-500">
            <Icon name="pin" size={12} /> <span className="truncate">{item.county}</span>
          </p>
        )}
      </div>
    </Link>
  )
}

// Variant 2: the photo does the talking - price first in bold, then the title and the time left in small gray text
function MinimalCard({ item }) {
  const t = useT()
  return (
    <Link to={`/items/${item.id}`} className="group flex min-w-0 flex-col">
      <div className="relative overflow-hidden rounded-lg">
        <ItemImage item={item} className="aspect-[4/5] w-full object-cover" sizes="50vw" />
        <div className="absolute right-1.5 bottom-1.5 z-10 origin-bottom-right scale-90">
          <WatchButton item={item} />
        </div>
      </div>
      <p className="mt-1.5 text-[15px] font-bold text-slate-900">{formatPrice(item.currentPrice)}</p>
      {item.buyNowAvailable && item.auctionType !== 'DUTCH' && (
        <p className="truncate text-[11px] font-medium text-emerald-700">
          {t('Cumpara acum')} {formatPrice(item.buyNowPrice)}
        </p>
      )}
      <p className="truncate text-[13px] text-slate-600">{item.name}</p>
      <p className="truncate text-[11px] text-slate-500">
        <RemainingText item={item} />
        {item.county && ` · ${item.county}`}
      </p>
    </Link>
  )
}

// The time left as plain text (variant 2 has no badges on the photo)
function RemainingText({ item }) {
  return (
    <span className="[&>*]:!bg-transparent [&>*]:!p-0 [&>*]:!text-[11px] [&>*]:!font-normal [&>*]:!text-slate-500">
      <Countdown endTime={item.endTime} active={item.active} startTime={item.startTime} />
    </span>
  )
}
