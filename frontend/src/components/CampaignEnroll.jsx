import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, formatDate, formatPrice } from '../api.js'
import { refreshDeals, themeOf } from '../campaigns.js'
import { Icon } from './icons.jsx'

// Item page, seller only: put the item in a seasonal campaign (Black Friday, Christmas...) with a discount on its
// "buy now" price. The discount applies by itself when the campaign starts and goes away when it ends.
export default function CampaignEnroll({ item, onChange }) {
  const [options, setOptions] = useState(null)
  const [error, setError] = useState('')

  const load = () =>
    api(`/campaigns/item/${item.id}`)
      .then(setOptions)
      .catch((err) => setError(err.message))
  useEffect(() => {
    load()
  }, [item.id, item.buyNowPrice]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!item.active || item.auctionType === 'DUTCH' || !options || options.campaigns.length === 0) return null

  async function act(promise) {
    setError('')
    try {
      await promise
      await load()
      await refreshDeals()
      onChange?.()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <section className="rounded-3xl bg-white/85 p-5 shadow-sm ring-1 ring-slate-200/80">
      <h3 className="flex items-center gap-2 font-semibold text-slate-900">
        <Icon name="tag" size={22} /> Campanii de reduceri
      </h3>
      <p className="mt-1 text-sm text-slate-600">
        Inscrie obiectul cu o reducere la „Cumpara acum”: apare in pagina campaniei, cu eticheta de reducere, iar cei care il urmaresc sunt
        anuntati cand incepe. Licitatia merge mai departe normal.
      </p>
      {!options.eligible && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">{options.reason}</p>}
      {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}
      {options.eligible && (
        <div className="mt-4 space-y-3">
          {options.campaigns.map((campaign) => (
            <CampaignRow
              key={campaign.id}
              campaign={campaign}
              item={item}
              enrollment={options.enrollments.find((e) => e.campaignId === campaign.id)}
              base={Number(options.baseBuyNow)}
              onEnroll={(percent) => act(api(`/campaigns/${campaign.id}/items/${item.id}`, { method: 'PUT', body: { discountPercent: percent } }))}
              onLeave={() => act(api(`/campaigns/${campaign.id}/items/${item.id}`, { method: 'DELETE' }))}
            />
          ))}
        </div>
      )}
    </section>
  )
}

function CampaignRow({ campaign, item, base, enrollment, onEnroll, onLeave }) {
  const theme = themeOf(campaign.theme)
  const [percent, setPercent] = useState(enrollment?.discountPercent ?? Math.min(20, campaign.maxDiscount))
  const preview = discounted(base, percent)
  const running = campaign.state === 'RUNNING'
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r px-2.5 py-0.5 text-xs font-bold ${theme.badge}`}>
          <Icon name={theme.icon} size={14} mono /> {campaign.name}
        </span>
        <span className="text-xs text-slate-600">
          {running ? 'acum, pana la ' + formatDate(campaign.endsAt) : formatDate(campaign.startsAt) + ' - ' + formatDate(campaign.endsAt)}
        </span>
        <Link to={`/campanii/${campaign.slug}`} className="ml-auto text-xs font-semibold text-indigo-700 hover:underline">
          Pagina campaniei
        </Link>
      </div>
      {enrollment ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-slate-800">
            <b>Inscris cu -{enrollment.discountPercent}%</b>: „Cumpara acum” {enrollment.applied ? 'este acum' : 'va fi'}{' '}
            <b>{formatPrice(enrollment.discountedBuyNow)}</b>
            {!enrollment.applied && running && <span className="text-amber-800"> (ofertele au depasit deja acest pret)</span>}
          </p>
          <button type="button" onClick={onLeave} className="rounded-lg px-3 py-1 font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50">
            Scoate din campanie
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="flex flex-1 items-center gap-3 text-sm">
            <span className="font-medium whitespace-nowrap text-slate-700">Reducere {percent}%</span>
            <input
              type="range"
              min={5}
              max={campaign.maxDiscount}
              step={5}
              value={percent}
              onChange={(e) => setPercent(Number(e.target.value))}
              className="min-w-32 flex-1 accent-indigo-600"
              aria-label={`Reducere pentru ${campaign.name}`}
            />
          </label>
          <span className="text-sm text-slate-700 tabular-nums">
            <s className="text-slate-500">{formatPrice(base)}</s> <b className="text-slate-900">{formatPrice(preview)}</b>
          </span>
          <button
            type="button"
            onClick={() => onEnroll(percent)}
            disabled={preview <= Number(item.currentPrice)}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
          >
            Inscrie
          </button>
        </div>
      )}
    </div>
  )
}

// Same rounding as the server (CampaignService.discounted): whole lei above 20 RON
function discounted(price, percent) {
  const value = Math.round(price * (100 - percent)) / 100
  return value > 20 ? Math.round(value) : value
}
