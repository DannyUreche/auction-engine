import { useEffect, useState } from 'react'
import { api, formatDate } from '../api.js'
import { BidsPerDay } from './AdminCharts.jsx'
import { DB_LEVELS, refreshDbLevel } from './DbWarningBar.jsx'
import { Icon } from './icons.jsx'
import { Alert, Button, Loading } from './ui.jsx'

// Admin tab "Baza de date": how much of the free database's monthly limits is used (transfer, compute hours, space),
// what used it, and a cleanup button. Loaded when the tab opens; it doesn't refresh by itself (asking is a query too).

// What a measured source is, in words (the raw route stays under it)
const SOURCES = [
  ['GET /api/items/search', 'Cautarea si listele de pe prima pagina'],
  ['GET /api/items/active', 'Lista veche de licitatii active (API)'],
  ['GET /api/items/by-seller', 'Articolele vanzatorului (pagina anuntului)'],
  ['GET /api/items/featured', 'Licitatia saptamanii'],
  ['GET /api/items/counties', 'Harta judetelor'],
  ['GET /api/items/{id}/price-prediction', '„Cat va ajunge?”'],
  ['GET /api/items/{id}/price-estimate', '„Cat valoreaza?”'],
  ['GET /api/items/{id}', 'Pagina unui anunt'],
  ['POST /api/items/{id}/presence', 'Cine e pe pagina unui anunt'],
  ['GET /api/images/{filename}?size=thumb', 'Poze mici (carduri)'],
  ['GET /api/images/{filename}?size=medium', 'Poze medii (pagina anuntului)'],
  ['GET /api/images/{filename}', 'Poze la marimea originala'],
  ['GET /api/bids/recent', 'Ultimele oferte (banda LIVE)'],
  ['GET /api/bids/{itemId}', 'Ofertele unui anunt'],
  ['GET /api/campaigns/deals', 'Reducerile de campanie'],
  ['GET /api/campaigns', 'Campaniile'],
  ['GET /api/stats', 'Cifrele de pe prima pagina'],
  ['GET /api/users/me', 'Contul celui logat'],
  ['GET /api/admin/items', 'Admin: tabelul de obiecte'],
  ['GET /api/admin/users', 'Admin: tabelul de utilizatori'],
  ['GET /api/admin/db', 'Admin: acest panou'],
  ['POST /api/admin/demo-data/bulk', 'Admin: catalogul demo mare'],
  ['POST /api/admin/demo-data/month', 'Admin: catalogul demo pe o luna'],
  ['POST /api/admin/demo-data', 'Admin: datele demo'],
  ['DELETE /api/admin/demo-data', 'Admin: stergerea datelor demo'],
  ['BackgroundJobs.auctions', 'Pornirea si inchiderea licitatiilor'],
  ['BackgroundJobs.orders', 'Termenele comenzilor'],
  ['BackgroundJobs.campaigns', 'Campaniile de reduceri'],
  ['BackgroundJobs.whileAwake', 'Curatenie, poze, moderare AI'],
  ['StatusService.check', 'Pagina de stare (salvarea verificarilor)'],
  ['DbUsageService.maybeStore', 'Acest contor (salvarea lui)'],
]
const sourceName = (source) => SOURCES.find(([key]) => key === source)?.[1] ?? null

// Romanian numbers with a comma: 1,5
const number = (value, digits = 1) => Number(value).toLocaleString('ro-RO', { maximumFractionDigits: digits })

export function formatBytes(bytes) {
  if (bytes >= 1e9) return `${number(bytes / 1e9, 2)} GB`
  if (bytes >= 1e6) return `${number(bytes / 1e6)} MB`
  if (bytes >= 1e3) return `${number(bytes / 1e3, 0)} KB`
  return `${number(bytes, 0)} B`
}

function duration(seconds) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.round((seconds % 3600) / 60)
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`
}

export default function DbUsagePanel() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [cleaning, setCleaning] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [scope, setScope] = useState('month')

  const load = () =>
    api('/admin/db')
      .then((value) => {
        setData(value)
        setError('')
      })
      .catch((err) => setError(err.message))

  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function cleanUp() {
    setCleaning(true)
    setError('')
    try {
      const result = await api('/admin/db/cleanup', { method: 'POST' })
      setData((current) => current && { ...current, lastCleanup: result })
    } catch (err) {
      setError(err.message)
    } finally {
      setCleaning(false)
    }
  }

  async function setEconomy(mode) {
    if (mode === data?.economy?.mode) return
    setSwitching(true)
    setError('')
    try {
      const economy = await api('/admin/db/economy', { method: 'POST', body: { mode } })
      setData((current) => current && { ...current, economy })
      refreshDbLevel()
    } catch (err) {
      setError(err.message)
    } finally {
      setSwitching(false)
    }
  }

  if (!data && !error) return <Loading />
  if (!data) {
    return (
      <div className="p-5">
        <Alert>{error}</Alert>
      </div>
    )
  }

  const { report, lastCleanup, economy } = data
  const { usage, storage } = report
  const look = DB_LEVELS[usage.level]
  const sources = scope === 'month' ? report.month : report.today
  // KB per day while the month is quiet, MB once a day passes a few MB (the chart's axis shows whole numbers)
  const big = Math.max(0, ...report.days.map((d) => d.bytesIn)) >= 4e6
  const days = report.days.map((d) => ({ day: d.day, bids: Math.round(d.bytesIn / (big ? 1e6 : 1e3)) }))
  const unit = big ? 'MB' : 'KB'

  return (
    <div className="space-y-8 p-5">
      <Alert>{error}</Alert>

      <section>
        <div
          className={`flex items-start gap-3 rounded-xl px-4 py-3 text-sm ring-1 ${
            look ? look.tone : 'bg-emerald-50 text-emerald-900 ring-emerald-200'
          }`}
        >
          <Icon name="database" size={20} mono />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{look ? `${look.label}: baza de date se apropie de o limita` : 'In regula: consumul e departe de limite'}</p>
            {usage.warnings.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {usage.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Planul gratuit Neon: 5 GB de transfer si 100 CU-ore de calcul pe luna (peste ele Neon opreste baza pana luna viitoare) si
          1 GB de spatiu (peste el nu se mai poate scrie). Primesti email la 50%, 75% si 90%.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <MeterCard
          title="Transfer luna asta"
          meter={usage.transfer}
          value={`${formatBytes(usage.transfer.used * 1e6)} din ${formatBytes(usage.transfer.budget * 1e6)}`}
          note={`La ritmul de pana acum: ~${formatBytes(usage.transfer.projected * 1e6)} la sfarsitul lunii`}
        />
        <MeterCard
          title="Ore de calcul"
          meter={usage.compute}
          value={`${number(usage.compute.used)} din ${number(usage.compute.budget, 0)} CU-ore`}
          note={`Treaza ${duration(usage.awakeSeconds)} luna asta · ~${number(usage.compute.projected)} CU-ore la sfarsitul lunii`}
        />
        <MeterCard
          title="Spatiu ocupat"
          meter={usage.storage ?? { percent: (storage.databaseBytes * 100) / storage.limitBytes }}
          value={`${formatBytes(storage.databaseBytes)} din ${number(storage.limitBytes / 2 ** 30)} GB`}
          note="Ramane pana se sterge: datele demo si pozele ocupa cel mai mult"
        />
      </section>

      <p className="-mt-4 text-xs text-slate-500">
        {usage.measuredOnly
          ? `Cifre masurate de aplicatie (din ${formatDate(report.measuredSince)}; backup-urile si consola Neon nu se vad aici). Cu NEON_API_KEY si NEON_PROJECT_ID setate pe Render apar si cifrele Neon.`
          : `Neon: ${formatBytes(usage.neon.transferBytes ?? 0)} transfer, ${number(usage.neon.computeHours ?? 0)} CU-ore, ${formatBytes(usage.neon.storageBytes ?? 0)} spatiu.`}
        {usage.neon?.error && ` ${usage.neon.error}`}
      </p>

      {economy && <EconomyCard economy={economy} onChange={setEconomy} switching={switching} />}

      <section>
        <h3 className="text-sm font-bold tracking-wide text-slate-500 uppercase">Transfer pe zi, luna asta ({unit})</h3>
        <div className="mt-3">
          <BidsPerDay days={days} unit={[unit, unit]} summary={`Transferul bazei de date pe fiecare zi a lunii, in ${unit}`} />
        </div>
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold tracking-wide text-slate-500 uppercase">Ce a consumat transferul</h3>
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            {[
              ['month', 'Luna asta'],
              ['today', 'Azi'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setScope(key)}
                aria-pressed={scope === key}
                className={`rounded-md px-3 py-1 ${scope === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <SourcesTable sources={sources} />
      </section>

      <section className="grid gap-8 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-bold tracking-wide text-slate-500 uppercase">Ce ocupa spatiu</h3>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {storage.tables.map((table) => (
              <li key={table.name} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate font-mono text-xs text-slate-700">{table.name}</span>
                <span className="shrink-0 text-slate-500">
                  {number(table.rows, 0)} randuri · <b className="text-slate-900">{formatBytes(table.bytes)}</b>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-bold tracking-wide text-slate-500 uppercase">Curatenie</h3>
          <p className="mt-3 text-sm text-slate-600">
            Se face singura o data pe zi, cand baza e oricum treaza. Sterge doar ce nu mai foloseste nimeni: coduri si linkuri
            expirate, notificari citite mai vechi de 90 de zile, poze fara anunt si istoricul vechi al contoarelor.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={cleanUp} loading={cleaning}>
              Curata acum
            </Button>
            {lastCleanup && (
              <span className="text-xs text-slate-500">
                Ultima: {formatDate(lastCleanup.at)} · {lastCleanup.by ?? 'automat'} · {number(lastCleanup.deleted, 0)} randuri sterse
              </span>
            )}
          </div>
          {lastCleanup?.rules?.some((rule) => rule.deleted > 0) && (
            <ul className="mt-3 space-y-1 text-xs text-slate-600">
              {lastCleanup.rules
                .filter((rule) => rule.deleted > 0)
                .map((rule) => (
                  <li key={rule.label}>
                    <b className="text-slate-900">{number(rule.deleted, 0)}</b> · {rule.label} (raman {rule.keep})
                  </li>
                ))}
            </ul>
          )}
        </div>
      </section>

      <section>
        <h3 className="text-sm font-bold tracking-wide text-slate-500 uppercase">Ce consuma cel mai repede</h3>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Datele demo multe (catalogul mare): fiecare lista si fiecare pagina de admin le citeste. Sterge-le cand nu mai ai nevoie de ele.</li>
          <li>Backup-urile: fiecare copie descarca toata baza (pozele mici si medii nu intra in copie, se refac singure).</li>
          <li>Un tab lasat deschis nu mai consuma: paginile se opresc dupa 20 de minute fara miscare si cand tabul e ascuns.</li>
          <li>Baza doarme dupa 5 minute fara cereri; orele de calcul se numara doar cat e treaza.</li>
        </ul>
      </section>
    </div>
  )
}

const ECONOMY_MODES = [
  ['AUTO', 'Automat'],
  ['ON', 'Pornit'],
  ['OFF', 'Oprit'],
]

// The economy mode (DbEconomy on the server): whether it is on, why, and the admin's switch
function EconomyCard({ economy, onChange, switching }) {
  return (
    <section className={`rounded-xl p-4 ring-1 ${economy.active ? DB_LEVELS.WATCH.tone : 'bg-white shadow-sm ring-slate-200'}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Mod economic</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{economy.active ? 'Pornit' : 'Oprit'}</p>
          <p className="mt-0.5 text-sm text-slate-700">{economy.reason ?? 'Porneste singur daca e nevoie.'}</p>
          {economy.since && <p className="mt-0.5 text-xs text-slate-500">{`Pornit singur pe ${formatDate(economy.since)}`}</p>}
        </div>
        <div role="group" aria-label="Modul economic" className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
          {ECONOMY_MODES.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              disabled={switching}
              aria-pressed={economy.mode === key}
              className={`rounded-md px-3 py-1 disabled:opacity-60 ${economy.mode === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-3 text-sm text-slate-700">
        {`Ultima ora: ${number(economy.lastHourMb)} MB din ${number(economy.hourLimitMb, 0)} MB pe ora`}
        {' · '}
        {`Cereri grele refuzate de la pornirea serverului: ${number(economy.refused, 0)}`}
      </p>
      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-slate-500">
        <li>
          {`Porneste singur cand intr-o ora baza trimite peste limita pe ora (de ${number(economy.hourFactor, 0)} ori ritmul care incape in transferul lunii) sau cand s-a folosit 90% din transferul lunii.`}
        </li>
        <li>
          {`Cat e pornit, cautarile si listele grele pe care cache-ul nu le stie au impreuna ${economy.heavyReadsPerMinute} de cereri pe minut pentru tot site-ul; peste ele vizitatorii primesc „incearca din nou peste un minut”.`}
        </li>
        <li>Raspunsurile din cache tin 10 minute in loc de 2, iar micsorarea pozelor vechi asteapta. Administratorii nu sunt limitati.</li>
        <li>
          Se opreste singur dupa cel putin 15 minute, cand ultima ora coboara sub jumatate din limita. „Pornit” si „Oprit” tin pana schimbi din
          nou sau pana reporneste serverul.
        </li>
      </ul>
    </section>
  )
}

function MeterCard({ title, meter, value, note }) {
  const percent = Math.min(100, Math.max(0, meter.percent))
  const projected = meter.projectedPercent != null ? Math.min(100, meter.projectedPercent) : null
  const fill = meter.percent >= 90 ? 'bg-red-600' : meter.percent >= 75 ? 'bg-orange-500' : meter.percent >= 50 ? 'bg-amber-500' : 'bg-indigo-600'
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</p>
      <p className="mt-1 text-lg font-bold text-slate-900">
        {number(meter.percent)}% <span className="text-sm font-medium text-slate-500">· {value}</span>
      </p>
      <div
        className="relative mt-3 h-2.5 rounded-full bg-slate-100"
        role="meter"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
      >
        <div className={`h-full rounded-full ${fill}`} style={{ width: `${Math.max(percent, percent > 0 ? 1.5 : 0)}%` }} />
        {/* where the month would end at the pace so far */}
        {projected != null && projected > percent && (
          <span className="absolute top-[-3px] h-4 w-0.5 rounded bg-slate-500" style={{ left: `calc(${projected}% - 1px)` }} title="La sfarsitul lunii, la ritmul de pana acum" />
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">{note}</p>
    </div>
  )
}

function SourcesTable({ sources }) {
  if (sources.length === 0) return <p className="mt-3 text-sm text-slate-500">Nimic masurat inca.</p>
  const total = sources.reduce((sum, source) => sum + source.bytesIn, 0) || 1
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
            <th className="py-2 pr-3">Ce</th>
            <th className="py-2 pr-3 text-right">Transfer</th>
            <th className="py-2 pr-3 text-right">Din total</th>
            <th className="py-2 pr-3 text-right">Cereri</th>
            <th className="py-2 text-right">Pe cerere</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {sources.slice(0, 15).map((source) => (
            <tr key={source.source}>
              <td className="max-w-[22rem] py-2 pr-3">
                <span className="block truncate text-slate-900">{sourceName(source.source) ?? source.source}</span>
                {sourceName(source.source) && <span className="block truncate font-mono text-[11px] text-slate-500">{source.source}</span>}
              </td>
              <td className="py-2 pr-3 text-right font-semibold whitespace-nowrap text-slate-900">{formatBytes(source.bytesIn)}</td>
              <td className="py-2 pr-3 text-right text-slate-600">{number((source.bytesIn * 100) / total)}%</td>
              <td className="py-2 pr-3 text-right text-slate-600">{number(source.calls, 0)}</td>
              <td className="py-2 text-right whitespace-nowrap text-slate-600">{source.calls > 0 ? formatBytes(source.bytesIn / source.calls) : '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
