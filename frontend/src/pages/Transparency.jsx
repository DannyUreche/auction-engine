import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, formatDate } from '../api.js'
import { Icon } from '../components/icons.jsx'
import { GROUNDS, groundLabel } from '../components/ModerationDialog.jsx'
import { Alert, Card, Loading } from '../components/ui.jsx'

// Transparency report (/transparenta, DSA art. 15/24): what was reported, what was decided, how fast, and how
// appeals ended - counts only, from GET /api/transparency
export default function Transparency() {
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api('/transparency', { auth: false })
      .then(setReport)
      .catch((err) => setError(err.message))
  }, [])

  if (error) return <Alert>{error}</Alert>
  if (!report) return <Loading />

  const decisions = Object.values(report.decisionsByAction).reduce((a, b) => a + b, 0)
  return (
    <div className="space-y-8">
      <section className="stay-dark relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-8 text-white shadow-2xl ring-1 ring-white/10 sm:px-10">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="animate-float absolute -top-24 -left-10 h-72 w-72 rounded-full bg-emerald-600/30 blur-3xl" />
          <div className="animate-float-slow absolute -right-16 -bottom-28 h-80 w-80 rounded-full bg-indigo-600/35 blur-3xl" />
        </div>
        <div className="relative">
          <p className="text-xs font-semibold tracking-[0.2em] text-emerald-200/80 uppercase">Raport de transparenta</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">Cum moderam platforma</h1>
          <p className="mt-2 max-w-2xl text-sm text-white/75">
            Conform Regulamentului european privind serviciile digitale (DSA): ce ni s-a raportat, ce am decis si cum s-au incheiat contestatiile.
            Doar cifre, fara date personale. Actualizat {formatDate(report.generatedAt)}.
          </p>
          <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Raportari primite" value={report.reports} hint={`${report.reportsFromAi} semnalate de moderarea automata`} />
            <Kpi label="Decizii luate" value={decisions} hint={`${report.decisionsWithAiDetection} cu detectie automata, toate decise de oameni`} />
            <Kpi label="Timp median pana la decizie" value={report.medianHoursToDecision == null ? '—' : `${report.medianHoursToDecision} h`} />
            <Kpi label="Contestatii" value={report.appeals} hint={`${report.appealsReversed} admise · ${report.appealsUpheld} respinse · ${report.appealsPending} in analiza`} />
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <Icon name="flag" size={20} /> Raportari dupa motiv
          </h2>
          <Bars rows={GROUNDS.map(([key, label]) => [label, report.reportsByReason[key] ?? 0])} />
          <p className="mt-4 text-sm text-slate-600">
            {plural(report.reportsDismissed, 'raportare verificata si respinsa', 'raportari verificate si respinse')} (anuntul respecta regulile),{' '}
            {report.reportsOpen} in analiza.
            Cine raporteaza primeste raspunsul.
          </p>
        </Card>
        <Card>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <Icon name="shield" size={20} /> Decizii dupa temei
          </h2>
          <Bars rows={Object.entries(report.decisionsByGround).map(([key, count]) => [groundLabel(key), count])} />
          <p className="mt-4 text-sm text-slate-600">
            {plural(report.decisionsByAction.ITEM_REMOVED ?? 0, 'anunt eliminat', 'anunturi eliminate')},{' '}
            {plural(report.decisionsByAction.ACCOUNT_BLOCKED ?? 0, 'cont blocat', 'conturi blocate')}. Fiecare decizie e
            motivata catre persoana afectata si poate fi contestata in 6 luni.
          </p>
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold text-slate-900">Cum functioneaza</h2>
        <ol className="mt-3 grid gap-3 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['flag', 'Raportare', 'Oricine poate raporta un anunt; moderarea automata semnaleaza si ea anunturi suspecte.'],
            ['eye', 'Verificare umana', 'Un administrator verifica fiecare semnalare. Automatizarea nu elimina si nu blocheaza nimic singura.'],
            ['mail', 'Motivare', 'Cel afectat primeste temeiul si explicatia deciziei, pe site si pe email.'],
            ['shield', 'Contestatie', 'Decizia poate fi contestata o data, in 6 luni, si chiar dintr-un cont blocat.'],
          ].map(([icon, title, text], index) => (
            <li key={title} className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
              <span className="flex items-center gap-2 font-semibold text-slate-900">
                <Icon name={icon} size={20} /> {index + 1}. {title}
              </span>
              <span className="mt-1 block text-slate-600">{text}</span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-slate-600">
          Regulile sunt in{' '}
          <Link to="/termeni" className="font-semibold text-indigo-700 hover:underline">
            Termeni
          </Link>
          ; datele pe care le pastram sunt descrise in{' '}
          <Link to="/confidentialitate" className="font-semibold text-indigo-700 hover:underline">
            Politica de confidentialitate
          </Link>
          .
        </p>
      </Card>
    </div>
  )
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`
}

function Kpi({ label, value, hint }) {
  return (
    <div className="rounded-2xl bg-white/[0.06] px-4 py-3 ring-1 ring-white/10">
      <p className="text-[11px] font-semibold tracking-wide text-white/70 uppercase">{label}</p>
      <p className="mt-1 text-2xl font-black tabular-nums">{value}</p>
      {hint && <p className="text-[11px] text-white/65">{hint}</p>}
    </div>
  )
}

function Bars({ rows }) {
  const max = Math.max(1, ...rows.map(([, count]) => count))
  if (rows.length === 0) return <p className="mt-4 text-sm text-slate-500">Nicio decizie inca.</p>
  return (
    <ul className="mt-4 space-y-2.5">
      {rows.map(([label, count]) => (
        <li key={label} className="grid grid-cols-[minmax(0,16rem)_1fr_2.5rem] items-center gap-3 text-sm">
          <span className="truncate text-slate-700">{label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
            <span className="block h-full rounded-full bg-indigo-500" style={{ width: `${(count / max) * 100}%` }} />
          </span>
          <span className="text-right font-semibold text-slate-900 tabular-nums">{count}</span>
        </li>
      ))}
    </ul>
  )
}
