import { useEffect, useState } from 'react'
import { api, formatDate, parseDate } from '../api.js'
import { Icon } from '../components/icons.jsx'
import { Alert, Card, Loading } from '../components/ui.jsx'
import { pollWhileVisible } from '../pollVisible.js'

// Public status page (/status): overall state, uptime over 24 h and 7 days from the per-minute checks
// (StatusService), response times, components and incidents. Refreshes every minute.
const STATES = {
  OK: { label: 'Toate sistemele functioneaza', tone: 'from-emerald-500 to-teal-500', dot: 'bg-emerald-400' },
  DEGRADED: { label: 'Functionare incetinita', tone: 'from-amber-500 to-orange-500', dot: 'bg-amber-300' },
  DOWN: { label: 'Probleme in acest moment', tone: 'from-rose-600 to-red-600', dot: 'bg-rose-300' },
}

export default function Status() {
  const [status, setStatus] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const load = () =>
      api('/status', { auth: false })
        .then((data) => {
          setStatus(data)
          setError('')
        })
        .catch((err) => setError(err.message))
    load()
    return pollWhileVisible(load, 60_000)
  }, [])

  if (error && !status) return <Alert>{error}</Alert>
  if (!status) return <Loading />
  const state = STATES[status.status] ?? STATES.DOWN

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className={`stay-dark relative overflow-hidden rounded-3xl bg-gradient-to-r ${state.tone} px-6 py-8 text-white shadow-xl sm:px-10`}>
        <p className="text-xs font-semibold tracking-[0.2em] text-white/80 uppercase">Status Licitatii.live</p>
        <h1 className="mt-2 flex items-center gap-3 text-2xl font-black sm:text-3xl">
          <span className="relative flex h-3.5 w-3.5">
            <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${state.dot} opacity-75`} />
            <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-white" />
          </span>
          {state.label}
        </h1>
        <p className="mt-2 text-sm text-white/85">
          {status.checkedAt ? `Ultima verificare: ${formatDate(status.checkedAt)}. ` : ''}Aplicatia se verifica singura in fiecare minut; pagina se
          actualizeaza automat
        </p>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Disponibilitate 24 h" value={percent(status.uptime24h)} />
        <Stat label="Disponibilitate 7 zile" value={percent(status.uptime7d)} />
        <Stat label="Raspuns mediu (1 h)" value={status.avgMsLastHour == null ? '—' : `${status.avgMsLastHour} ms`} />
        <Stat label="Cereri in ultima ora" value={status.requestsLastHour.toLocaleString('ro-RO')} />
      </div>

      <Card>
        <h2 className="font-semibold text-slate-900">Componente</h2>
        <ul className="mt-3 divide-y divide-slate-200/70">
          {status.components.map((component) => (
            <li key={component.name} className="flex items-center justify-between gap-3 py-2.5">
              <span className="flex items-center gap-2 font-medium text-slate-800">
                <span className={`h-2.5 w-2.5 rounded-full ${component.ok ? 'bg-emerald-500' : 'bg-rose-500'}`} aria-hidden="true" />
                {component.name}
              </span>
              <span className="text-sm text-slate-600">
                {component.ok ? 'Functioneaza' : 'Problema'} · {component.detail}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Ultimele 24 de ore</h2>
          <Legend />
        </div>
        <Bars buckets={status.hours} label={(start) => `${parseDate(start).getHours()}:00`} />
        <h2 className="mt-6 font-semibold text-slate-900">Ultimele 7 zile</h2>
        <Bars buckets={status.days} label={(start) => parseDate(start).toLocaleDateString('ro-RO', { weekday: 'short', day: 'numeric' })} />
      </Card>

      <Card>
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <Icon name="flag" size={20} /> Incidente in ultimele 7 zile
        </h2>
        {status.incidents.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">Niciun incident.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {status.incidents.map((incident) => (
              <li key={incident.start} className="rounded-xl bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200">
                <b className="text-slate-900">{incident.kind}</b>
                <span className="text-slate-600">
                  {' '}
                  · {formatDate(incident.start)}
                  {incident.end ? ` - ${formatDate(incident.end)}` : ' - acum'} ({incident.minutes} min)
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-600">
          Repornirile pentru o versiune noua (cateva minute) apar tot ca incidente. In plus, un serviciu extern verifica site-ul la 10 minute si
          deschide automat o alerta daca nu raspunde.
        </p>
      </Card>
    </div>
  )
}

function percent(value) {
  return value == null ? '—' : `${value.toLocaleString('ro-RO')}%`
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl bg-white/85 p-4 shadow-sm ring-1 ring-slate-200/80">
      <p className="text-[11px] font-semibold tracking-wide text-slate-600 uppercase">{label}</p>
      <p className="mt-1 text-2xl font-black text-slate-900 tabular-nums">{value}</p>
    </div>
  )
}

const color = (uptime) => (uptime == null ? 'bg-slate-200' : uptime >= 99.5 ? 'bg-emerald-500' : uptime >= 95 ? 'bg-amber-400' : 'bg-rose-500')

// One bar per hour / day, colored by uptime; details on hover and for screen readers
function Bars({ buckets, label }) {
  return (
    <div className="mt-3">
      <ol className="flex h-10 items-stretch gap-1">
        {buckets.map((bucket) => {
          const text = `${label(bucket.start)}: ${bucket.uptime == null ? 'fara date' : `${bucket.uptime}% disponibil`}${bucket.avgMs ? `, ${bucket.avgMs} ms` : ''}`
          return (
            <li key={bucket.start} className="group relative flex-1">
              <span className={`block h-full rounded-md ${color(bucket.uptime)} transition group-hover:opacity-80`} title={text} />
              <span className="sr-only">{text}</span>
            </li>
          )
        })}
      </ol>
      <div className="mt-1 flex justify-between text-[11px] text-slate-600">
        <span>{label(buckets[0].start)}</span>
        <span>acum</span>
      </div>
    </div>
  )
}

function Legend() {
  return (
    <span className="flex items-center gap-3 text-[11px] text-slate-600">
      {[
        ['bg-emerald-500', '≥ 99,5%'],
        ['bg-amber-400', '≥ 95%'],
        ['bg-rose-500', 'sub 95%'],
        ['bg-slate-200', 'fara date'],
      ].map(([tone, text]) => (
        <span key={text} className="flex items-center gap-1">
          <span className={`h-2.5 w-2.5 rounded-sm ${tone}`} aria-hidden="true" /> {text}
        </span>
      ))}
    </span>
  )
}
