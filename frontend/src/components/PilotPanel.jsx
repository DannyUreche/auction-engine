import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, formatDate } from '../api.js'
import { BidsPerDay } from './AdminCharts.jsx'
import { Icon } from './icons.jsx'
import { Alert, Loading } from './ui.jsx'

const KIND = {
  BUG: { label: 'Problema', icon: 'bolt', tone: 'bg-rose-100 text-rose-800' },
  IDEA: { label: 'Idee', icon: 'sparkles', tone: 'bg-indigo-100 text-indigo-800' },
  PRAISE: { label: 'Apreciere', icon: 'heart', tone: 'bg-emerald-100 text-emerald-800' },
  OTHER: { label: 'Altceva', icon: 'chat', tone: 'bg-slate-100 text-slate-800' },
}

// Admin tab "Pilot": how the test with real users goes since its start date (GET /api/admin/pilot) - activity, the
// funnel new account -> bid -> won -> order completed, daily active users, and the testers' feedback to work through.
export default function PilotPanel() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [start, setStart] = useState('')
  const [filter, setFilter] = useState('NEW')

  const load = () =>
    api('/admin/pilot')
      .then((pilot) => {
        setData(pilot)
        setStart(pilot.start)
      })
      .catch((err) => setError(err.message))
  useEffect(() => {
    load()
  }, [])

  async function act(promise) {
    setError('')
    try {
      await promise
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  if (!data) return error ? <Alert>{error}</Alert> : <Loading />
  const firstStep = Object.values(data.funnel)[0] || 0
  const shown = data.feedback.filter((f) => filter === 'ALL' || f.status === filter || (filter !== 'DONE' && filter === f.kind))
  const open = data.feedback.filter((f) => f.status === 'NEW').length

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-xl text-sm text-slate-600">
          Pilotul cu utilizatori reali: cifrele de la data de inceput (conturile demo si cele din testul de incarcare nu sunt numarate) si
          feedback-ul trimis din butonul din coltul paginii.
        </p>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            act(api('/admin/pilot/start', { method: 'POST', body: { start } }))
          }}
        >
          <label className="text-sm">
            <span className="mb-1 block font-medium text-slate-700">Inceputul pilotului</span>
            <input
              type="date"
              value={start}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setStart(e.target.value)}
              className="rounded-xl border-0 bg-white px-3 py-2 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </label>
          <button type="submit" disabled={start === data.start} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50">
            Salveaza
          </button>
        </form>
      </div>
      {error && <Alert>{error}</Alert>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile icon="timer" label="Zile de pilot" value={data.days} />
        <Tile icon="star" label="Conturi noi" value={data.newUsers} />
        <Tile icon="eye" label="Utilizatori activi" value={data.activeUsers} hint={`${data.returningUsers} au revenit in 2+ zile`} />
        <Tile icon="chat" label="Feedback" value={data.feedbackCount} hint={data.averageRating ? `nota medie ${data.averageRating} / 5` : 'fara note inca'} />
        <Tile icon="box" label="Anunturi" value={data.itemsListed} />
        <Tile icon="gavel" label="Oferte" value={data.bids} />
        <Tile icon="cart" label="Vandute" value={data.sold} />
        <Tile icon="trophy" label="Comenzi finalizate" value={data.ordersCompleted} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl bg-white/85 p-5 shadow-sm ring-1 ring-slate-200/80">
          <h3 className="font-semibold text-slate-900">Palnia conturilor noi</h3>
          <p className="mb-4 text-xs text-slate-600">Cati dintre cei care si-au facut cont in pilot au ajuns la fiecare pas</p>
          <ol className="space-y-3">
            {Object.entries(data.funnel).map(([step, count], i) => {
              const share = firstStep ? Math.round((count / firstStep) * 100) : 0
              return (
                <li key={step}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium text-slate-800">
                      {i + 1}. {step}
                    </span>
                    <span className="text-slate-600 tabular-nums">
                      <b className="text-slate-900">{count}</b> {i > 0 && `· ${share}%`}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${i === 0 ? (count ? 100 : 0) : share}%` }} />
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
        <section className="rounded-2xl bg-white/85 p-5 shadow-sm ring-1 ring-slate-200/80">
          <h3 className="font-semibold text-slate-900">Utilizatori activi pe zi</h3>
          <p className="mb-2 text-xs text-slate-600">Au licitat, au pus un anunt sau au scris (chat, intrebari, comentarii live)</p>
          <BidsPerDay
            days={data.daily.map((d) => ({ day: d.day, bids: d.activeUsers }))}
            unit={['utilizator activ', 'utilizatori activi']}
            summary={`Utilizatori activi pe zi in ultimele ${data.daily.length} zile, maxim ${Math.max(0, ...data.daily.map((d) => d.activeUsers))}`}
          />
        </section>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-semibold text-slate-900">
            <Icon name="chat" size={20} /> Feedback {open > 0 && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800">{open} noi</span>}
          </h3>
          <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 text-sm">
            {[
              ['NEW', 'De rezolvat'],
              ['BUG', 'Probleme'],
              ['IDEA', 'Idei'],
              ['DONE', 'Rezolvate'],
              ['ALL', 'Toate'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={`rounded-lg px-3 py-1 font-semibold transition ${filter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {label}
                {KIND[key] && <span className="ml-1 text-slate-600 tabular-nums">{data.feedbackByKind[key]}</span>}
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 && (
          <p className="rounded-2xl bg-white/85 p-8 text-center text-slate-600 ring-1 ring-slate-200/80">
            {data.feedbackCount === 0 ? 'Niciun feedback inca. Butonul „Feedback” e in coltul din stanga jos al fiecarei pagini.' : 'Nimic in aceasta lista.'}
          </p>
        )}
        {shown.map((f, index) => {
          const kind = KIND[f.kind] ?? KIND.OTHER
          const done = f.status === 'DONE'
          return (
            <article
              key={f.id}
              className={`animate-fade-up rounded-2xl bg-white/85 p-4 shadow-sm ring-1 ring-slate-200/80 ${done ? 'opacity-70' : ''}`}
              style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
            >
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${kind.tone}`}>
                  <Icon name={kind.icon} size={14} mono /> {kind.label}
                </span>
                {f.rating && <span className="font-semibold text-amber-700">{'★'.repeat(f.rating)}<span className="text-slate-300">{'★'.repeat(5 - f.rating)}</span></span>}
                <span className="text-slate-600">
                  {f.username ? (
                    <Link to={`/users/${encodeURIComponent(f.username)}`} className="font-semibold text-slate-800 hover:text-indigo-700">
                      {f.username}
                    </Link>
                  ) : (
                    'vizitator'
                  )}{' '}
                  · {formatDate(f.createdAt)} · {f.browser ?? 'browser necunoscut'} ·{' '}
                  <Link to={f.path} className="font-mono text-indigo-700 hover:underline">
                    {f.path}
                  </Link>
                </span>
                <button
                  type="button"
                  onClick={() => act(api(`/admin/feedback/${f.id}/done?done=${!done}`, { method: 'POST' }))}
                  className={`ml-auto rounded-lg px-3 py-1 font-semibold ring-1 transition ${
                    done ? 'bg-white text-slate-700 ring-slate-300 hover:ring-indigo-400' : 'bg-emerald-600 text-white ring-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {done ? 'Redeschide' : 'Rezolvat'}
                </button>
              </div>
              <p className="mt-2 text-sm whitespace-pre-line text-slate-800">{f.message}</p>
            </article>
          )
        })}
      </section>
    </div>
  )
}

function Tile({ icon, label, value, hint }) {
  return (
    <div className="rounded-2xl bg-white/85 p-4 shadow-sm ring-1 ring-slate-200/80">
      <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-600 uppercase">
        <Icon name={icon} size={16} /> {label}
      </p>
      <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{value}</p>
      {hint && <p className="text-xs text-slate-600">{hint}</p>}
    </div>
  )
}
