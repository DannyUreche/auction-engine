import { useEffect, useState } from 'react'
import { api, formatPrice } from '../api.js'
import { Icon } from './icons.jsx'
import { Card } from './ui.jsx'

// "Cat va ajunge?": forecast of the final price of a running classic auction (PricePredictionService), drawn as
// a track from the current price to the expected one with the likely range as a band. Reloads when the price
// changes; hidden without enough comparable sales.
export default function PricePrediction({ item }) {
  const [prediction, setPrediction] = useState(null)
  const eligible = item.active && item.started && item.auctionType !== 'DUTCH'

  useEffect(() => {
    if (!eligible) {
      setPrediction(null)
      return
    }
    api(`/items/${item.id}/price-prediction`, { auth: false })
      .then((data) => setPrediction(data || null))
      .catch(() => setPrediction(null))
  }, [item.id, item.currentPrice, eligible])

  if (!prediction) return null
  const current = Number(prediction.current)
  const expected = Number(prediction.expected)
  const low = Number(prediction.low)
  const high = Number(prediction.high)
  const top = Math.max(high, expected, current) * 1.08
  const pos = (value) => `${(value / top) * 100}%`

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          <Icon name="chart" size={24} /> Cat va ajunge?
        </h2>
        <span className="text-xs text-slate-500">estimare statistica, nu o garantie</span>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Pret final probabil</p>
          <p className="bg-gradient-to-r from-indigo-600 to-fuchsia-600 bg-clip-text text-4xl font-black text-transparent">~{formatPrice(expected)}</p>
        </div>
        <p className="pb-1 text-sm text-slate-600">
          intre <b className="text-slate-900">{formatPrice(low)}</b> si <b className="text-slate-900">{formatPrice(high)}</b>
        </p>
      </div>

      {/* Track: 0 -> current price (solid), likely range (band), expected (marker) */}
      <div className="relative mt-6 h-3 rounded-full bg-slate-100" aria-hidden="true">
        <div className="absolute inset-y-0 left-0 rounded-full bg-indigo-500" style={{ width: pos(current) }} />
        <div className="absolute inset-y-0 rounded-full bg-fuchsia-400/40 ring-1 ring-fuchsia-400" style={{ left: pos(low), width: `calc(${pos(high)} - ${pos(low)})` }} />
        <div className="absolute top-1/2 h-6 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fuchsia-600 shadow" style={{ left: pos(expected) }} />
      </div>
      <div className="relative mt-2 h-4 text-[11px] text-slate-500">
        <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: pos(current) }}>
          acum {formatPrice(current)}
        </span>
      </div>

      <p className="mt-4 text-sm text-slate-600">
        {prediction.basis === 'SIMILAR'
          ? `${prediction.samples} licitatii asemanatoare`
          : prediction.basis === 'CATEGORY'
            ? `${prediction.samples} licitatii din aceeasi categorie`
            : `${prediction.samples} licitatii incheiate pe site`}{' '}
        {prediction.growthPercent > 0 ? (
          <>
            au mai crescut in medie cu <b className="text-slate-900">{prediction.growthPercent}%</b> cand mai aveau {timeLeft(prediction.minutesLeft)} pana
            la final, cat are si aceasta acum.
            {prediction.buyNowLikely && (
              <>
                {' '}
                Asta ar trece de pretul Cumpara acum, deci probabil cineva il cumpara direct cu <b className="text-slate-900">{formatPrice(item.buyNowPrice)}</b>.
              </>
            )}
          </>
        ) : (
          <>
            nu au mai crescut cand mai aveau {timeLeft(prediction.minutesLeft)} pana la final: probabil se vinde aproape de pretul actual, daca nu apar
            oferte noi spre final.
          </>
        )}
      </p>
    </Card>
  )
}

function timeLeft(minutes) {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} ${hours === 1 ? 'ora' : 'ore'}`
  return `${Math.round(hours / 24)} zile`
}
