import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api.js'
import { Icon } from './icons.jsx'
import { Alert, Loading } from './ui.jsx'
import { useModerationDialog } from './ModerationDialog.jsx'

const SIGNAL_ICONS = { NEVER_WINS: 'trendDown', CONCENTRATION: 'chart', ONE_SELLER: 'pin', NEW_ACCOUNT: 'timer', REACTIVE: 'bolt', REAL_BUYER: 'trophy' }

// Admin tab "Risc": possible shill bidding (GET /api/admin/shill), highest score first. Each card explains the
// score with its signals; the admin blocks the bidder or marks the pair as checked. A hint, never an automatic verdict.
export default function ShillPanel() {
  const [suspects, setSuspects] = useState(null)
  const [error, setError] = useState('')
  const moderation = useModerationDialog()

  const load = () =>
    api('/admin/shill')
      .then(setSuspects)
      .catch((err) => setError(err.message))
  useEffect(() => {
    load()
  }, [])

  async function block(s) {
    const statement = await moderation.ask(`Blochezi contul „${s.bidder}”?`, {
      ground: 'FRAUD',
      explanation: `Licitare falsa (urcarea preturilor vanzatorului ${s.seller} fara intentia de a cumpara): ${s.signals
        .filter((signal) => signal.points > 0)
        .map((signal) => signal.text)
        .join('; ')}.`,
    })
    if (statement) await act(`/admin/users/${s.bidderId}/block`, statement)
  }

  async function act(path, body, question) {
    if (question && !window.confirm(question)) return
    try {
      await api(path, { method: 'POST', body })
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  if (!suspects) return error ? <Alert>{error}</Alert> : <Loading />
  return (
    <div className="space-y-4">
      {moderation.dialog}
      <p className="text-sm text-slate-600">
        Conturi care par sa urce preturile unui vanzator fara sa cumpere (shill bidding), calculat din comportament: concentrare, castiguri, varsta
        contului, oferte reactive. E un indiciu pentru verificare, nu o dovada.
      </p>
      {error && <Alert>{error}</Alert>}
      {suspects.length === 0 && (
        <p className="rounded-2xl bg-white/85 p-8 text-center text-slate-500 ring-1 ring-slate-200/80">Niciun tipar suspect in acest moment.</p>
      )}
      {suspects.map((s, index) => {
        const high = s.level === 'HIGH'
        return (
          <div
            key={`${s.bidderId}-${s.sellerId}`}
            className={`animate-fade-up rounded-2xl bg-white/85 p-4 shadow-sm ring-1 ${high ? 'ring-rose-300' : 'ring-amber-300'}`}
            style={{ animationDelay: `${index * 60}ms` }}
          >
            <div className="flex flex-wrap items-center gap-4">
              <Gauge score={s.score} high={high} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                  <Link to={`/users/${encodeURIComponent(s.bidder)}`} className="hover:text-indigo-700">
                    {s.bidder}
                  </Link>
                  <span className="text-slate-400">→</span>
                  <Link to={`/users/${encodeURIComponent(s.seller)}`} className="hover:text-indigo-700">
                    {s.seller}
                  </Link>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${high ? 'bg-rose-50 text-rose-700 ring-rose-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}`}>
                    {high ? 'Risc ridicat' : 'Suspect'}
                  </span>
                  {s.bidderBlocked && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">Blocat</span>}
                </p>
                <p className="text-xs text-slate-500">
                  {s.bids} oferte pe {s.items} {s.items === 1 ? 'obiect' : 'obiecte'} ale vanzatorului · {s.wins} castigate
                </p>
              </div>
              <div className="flex gap-2">
                {!s.bidderBlocked && (
                  <button
                    type="button"
                    onClick={() => block(s)}
                    className="rounded-xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-500"
                  >
                    Blocheaza licitatorul
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => act('/admin/shill/dismiss', { bidderId: s.bidderId, sellerId: s.sellerId })}
                  className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-300 hover:ring-indigo-400"
                >
                  E in regula
                </button>
              </div>
            </div>
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {s.signals.map((signal) => (
                <li key={signal.code} className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200/70">
                  <span className="mt-0.5 shrink-0">
                    <Icon name={SIGNAL_ICONS[signal.code] ?? 'flag'} size={16} />
                  </span>
                  <span className="flex-1">{signal.text}</span>
                  <span className={`shrink-0 text-xs font-bold tabular-nums ${signal.points < 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {signal.points > 0 ? '+' : ''}
                    {signal.points}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

// Circular score 0-100
function Gauge({ score, high }) {
  const radius = 22
  const circumference = 2 * Math.PI * radius
  return (
    <div className="relative h-14 w-14 shrink-0" title={`Scor de risc ${score}/100`}>
      <svg viewBox="0 0 56 56" className="h-full w-full -rotate-90">
        <circle cx="28" cy="28" r={radius} fill="none" stroke="var(--color-slate-200)" strokeWidth="6" />
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke={high ? '#e11d48' : '#f59e0b'}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - score / 100)}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-sm font-black text-slate-900">{score}</span>
    </div>
  )
}
