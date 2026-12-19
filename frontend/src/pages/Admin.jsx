import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, formatDate, formatPrice } from '../api.js'
import AdminCharts from '../components/AdminCharts.jsx'
import ErrorsPanel from '../components/ErrorsPanel.jsx'
import AuditLog from '../components/AuditLog.jsx'
import DisputesPanel from '../components/DisputesPanel.jsx'
import ShillPanel from '../components/ShillPanel.jsx'
import AppealsPanel from '../components/AppealsPanel.jsx'
import PilotPanel from '../components/PilotPanel.jsx'
import CampaignsAdmin from '../components/CampaignsAdmin.jsx'
import { useModerationDialog } from '../components/ModerationDialog.jsx'
import { Icon } from '../components/icons.jsx'
import ItemImage from '../components/ItemImage.jsx'
import { Alert, Badge, Button, Card, Input, Loading } from '../components/ui.jsx'
import { useAuctionEvents } from '../events.jsx'
import { throttle } from '../throttle.js'
import { changeAdminRows } from '../liveListings.js'
import { pageWatched } from '../pollVisible.js'
import DbUsagePanel from '../components/DbUsagePanel.jsx'

const TABS = [
  { key: 'items', label: 'Obiecte' },
  { key: 'users', label: 'Utilizatori' },
  { key: 'reports', label: 'Raportari' },
  { key: 'disputes', label: 'Dispute' },
  { key: 'risk', label: 'Risc' },
  { key: 'appeals', label: 'Contestatii' },
  { key: 'campaigns', label: 'Campanii' },
  { key: 'pilot', label: 'Pilot' },
  { key: 'errors', label: 'Erori' },
  { key: 'audit', label: 'Jurnal' },
  { key: 'db', label: 'Baza de date' },
]

// The items and users tables show the newest rows, this many at a time (the server searches the rest)
const PAGE = 100

// Pagina de administrare (doar pentru conturile din ADMIN_USERNAMES)
export default function Admin() {
  // the tab lives in the address (?tab=db), so the database alert emails can link straight to it
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'items'
  const setTab = (key) => setParams(key === 'items' ? {} : { tab: key }, { replace: true })
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  // full reloads (the first one and after an action): the charts follow them, not every live change
  const [loads, setLoads] = useState(0)
  const moderation = useModerationDialog()

  // The items and users tables: the newest PAGE rows, more on request, and a search done by the server. Loading every
  // listing and user (~1 MB with the demo catalog) on every refresh used up the free database's monthly transfer.
  const [search, setSearch] = useState({ items: '', users: '' })
  const [query, setQuery] = useState(search)
  const [limits, setLimits] = useState({ items: PAGE, users: PAGE })
  useEffect(() => {
    const id = setTimeout(() => setQuery(search), 300)
    return () => clearTimeout(id)
  }, [search])
  const listUrl = useCallback(
    (key) => `/admin/${key}?limit=${limits[key]}${query[key].trim() ? `&q=${encodeURIComponent(query[key].trim())}` : ''}`,
    [limits, query],
  )
  const listUrlRef = useRef(listUrl)
  listUrlRef.current = listUrl

  const load = useCallback(async () => {
    try {
      const [stats, items, users, reports] = await Promise.all([
        api('/admin/stats'),
        api(listUrlRef.current('items')),
        api(listUrlRef.current('users')),
        api('/admin/reports'),
      ])
      setData({ stats, items, users, reports })
      setLoads((count) => count + 1)
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // A new search or "Arata mai multe": only that table is asked again
  const loadList = useCallback((key) => {
    const url = listUrlRef.current(key)
    return api(url)
      .then((list) => {
        // typing on: an answer for an older search must not replace the newer one
        if (listUrlRef.current(key) !== url) return
        setData((current) => (current ? { ...current, [key]: list } : current))
      })
      .catch((err) => setError(err.message))
  }, [])
  const shown = useRef({ items: null, users: null })
  useEffect(() => {
    for (const key of ['items', 'users']) {
      const url = listUrl(key)
      if (shown.current[key] !== null && shown.current[key] !== url) loadList(key)
      shown.current[key] = url
    }
  }, [listUrl, loadList])

  // Live bids, closings and deletions change the items table in place; the counters follow at most every 30 s while
  // someone looks at the page. Reloading the tables on every bid moved ~1 MB out of the database each time.
  const refreshStats = useMemo(
    () =>
      throttle(() => {
        if (!pageWatched()) return
        api('/admin/stats')
          .then((stats) => setData((current) => (current ? { ...current, stats } : current)))
          .catch(() => {})
      }, 30000),
    [],
  )
  useAuctionEvents((event) => {
    if (event.type !== 'bid' && event.type !== 'closed' && event.type !== 'deleted') return
    setData((current) => (current ? { ...current, items: changeAdminRows(current.items, event) } : current))
    refreshStats()
  })

  async function closeNow(item) {
    if (!window.confirm(`Inchizi acum licitatia pentru "${item.name}"? Castiga oferta cea mai mare de acum.`)) return
    try {
      const updated = await api(`/admin/items/${item.id}/close`, { method: 'POST' })
      setMessage(
        updated.winner
          ? `Licitatia "${item.name}" a fost inchisa. Castigator: ${updated.winner}.`
          : `Licitatia "${item.name}" a fost inchisa fara oferte.`,
      )
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function featureItem(item) {
    setError('')
    setMessage('')
    try {
      await api(`/admin/items/${item.id}/feature`, { method: 'POST' })
      setMessage(`"${item.name}" este acum licitatia saptamanii (pe pagina principala).`)
    } catch (err) {
      setError(err.message)
    }
  }

  async function deleteItem(item) {
    const statement = await moderation.ask(`Stergi definitiv „${item.name}” (${item.bidsCount} oferte)?`)
    if (!statement) return
    try {
      await api(`/admin/items/${item.id}`, { method: 'DELETE', body: statement })
      setMessage(`Obiectul "${item.name}" a fost sters.`)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function dismissReport(report) {
    try {
      await api(`/admin/reports/${report.id}/dismiss`, { method: 'POST' })
      setMessage(`Raportarea pentru "${report.itemName}" a fost respinsa.`)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function toggleBlock(user) {
    const action = user.blocked ? 'unblock' : 'block'
    const statement = user.blocked ? undefined : await moderation.ask(`Blochezi contul „${user.username}”?`)
    if (!user.blocked && !statement) return
    try {
      await api(`/admin/users/${user.id}/${action}`, { method: 'POST', body: statement })
      setMessage(user.blocked ? `Contul "${user.username}" a fost deblocat.` : `Contul "${user.username}" a fost blocat.`)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  if (!data && !error) return <Loading />

  return (
    <div>
      {moderation.dialog}
      <div className="flex items-center gap-3">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Administrare</h1>
        <Badge tone="indigo">Admin</Badge>
      </div>
      <p className="mt-2 text-slate-500">Statistici, toate obiectele si toti utilizatorii platformei</p>

      <DemoDataPanel onChange={load} />
      <EmailPanel />
      <AdminCharts refreshKey={loads} />

      <div className="mt-6 space-y-3">
        <Alert>{error}</Alert>
        <Alert tone="success">{message}</Alert>
      </div>

      {data && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-6">
            <Stat label="Utilizatori" value={data.stats.users} />
            <Stat label="Obiecte" value={data.stats.items} />
            <Stat label="Licitatii active" value={data.stats.activeItems} />
            <Stat label="Oferte" value={data.stats.bids} />
            <Stat label="Obiecte vandute" value={data.stats.soldItems} />
            <Stat label="Valoare vanduta" value={formatPrice(data.stats.soldValue)} />
          </div>

          <div className="mt-8 flex gap-1 rounded-xl bg-slate-100 p-1 sm:inline-flex">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition sm:flex-none ${
                  tab === t.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
                {t.key === 'items' || t.key === 'users' ? (
                  <span className="ml-1.5 text-slate-400">{t.key === 'items' ? data.stats.items : data.stats.users}</span>
                ) : (
                  data[t.key] && <span className="ml-1.5 text-slate-400">{data[t.key].length}</span>
                )}
              </button>
            ))}
          </div>

          <Card className="mt-6 overflow-x-auto p-0">
            {(tab === 'items' || tab === 'users') && (
              <TableSearch
                value={search[tab]}
                onChange={(value) => setSearch((current) => ({ ...current, [tab]: value }))}
                placeholder={tab === 'items' ? 'Cauta dupa nume, vanzator, castigator sau id' : 'Cauta dupa username, email sau id'}
                shown={data[tab].length}
              />
            )}
            {tab === 'items' && <ItemsTable items={data.items} onClose={closeNow} onDelete={deleteItem} onFeature={featureItem} />}
            {tab === 'users' && <UsersTable users={data.users} onToggleBlock={toggleBlock} />}
            {(tab === 'items' || tab === 'users') && data[tab].length >= limits[tab] && limits[tab] < 1000 && (
              <div className="border-t border-slate-100 p-3 text-center">
                <Button variant="secondary" onClick={() => setLimits((current) => ({ ...current, [tab]: current[tab] + PAGE }))}>
                  Arata mai multe
                </Button>
              </div>
            )}
            {tab === 'db' && <DbUsagePanel />}
            {tab === 'errors' && <ErrorsPanel />}
            {tab === 'audit' && <AuditLog />}
            {tab === 'disputes' && <DisputesPanel />}
            {tab === 'risk' && <ShillPanel />}
            {tab === 'appeals' && <AppealsPanel />}
            {tab === 'pilot' && <PilotPanel />}
            {tab === 'campaigns' && <CampaignsAdmin />}
            {tab === 'reports' && (
              <ReportsTable
                reports={data.reports}
                onDismiss={dismissReport}
                onDeleteItem={(report) => deleteItem({ id: report.itemId, name: report.itemName, bidsCount: 'toate' })}
              />
            )}
          </Card>
        </>
      )}
    </div>
  )
}

function TableSearch({ value, onChange, placeholder, shown }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="max-w-sm"
      />
      <span className="text-xs text-slate-500">{`${shown} afisate, cele mai noi primele`}</span>
    </div>
  )
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <p className="text-xs font-medium tracking-wide text-slate-400 uppercase">{label}</p>
      <p className="mt-1 text-xl font-bold [overflow-wrap:anywhere] text-slate-900 xl:text-2xl">{value}</p>
    </div>
  )
}

const th = 'px-3 py-3 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase'
const td = 'px-3 py-3 text-sm whitespace-nowrap text-slate-700'

function ItemsTable({ items, onClose, onDelete, onFeature }) {
  if (items.length === 0) return <p className="p-6 text-sm text-slate-500">Nu exista obiecte.</p>
  return (
    <table className="min-w-full divide-y divide-slate-100">
      <thead className="bg-slate-50">
        <tr>
          <th className={th}>Obiect</th>
          <th className={th}>Vanzator</th>
          <th className={th}>Pret</th>
          <th className={th}>Oferte</th>
          <th className={th}>Stare</th>
          <th className={th}>Final</th>
          <th className={th}></th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {items.map((item) => (
          <tr key={item.id} className="hover:bg-slate-50">
            <td className={td}>
              <Link to={`/items/${item.id}`} className="flex items-center gap-3 font-medium text-slate-900 hover:text-indigo-600">
                <ItemImage item={item} small className="h-10 w-10 shrink-0 rounded-lg" />
                <span className="max-w-44 truncate" title={item.name}>{item.name}</span>
              </Link>
            </td>
            <td className={td}>{item.seller}</td>
            <td className={`${td} font-semibold text-slate-900`}>{formatPrice(item.currentPrice)}</td>
            <td className={td}>{item.bidsCount}</td>
            <td className={td}>
              {item.active ? (
                <Badge tone="green">Activa</Badge>
              ) : item.winner ? (
                <Badge tone="amber">
                    <Icon name="trophy" size={14} /> {item.winner}
                  </Badge>
              ) : (
                <Badge tone="gray">Fara oferte</Badge>
              )}
            </td>
            <td className={`${td} text-xs text-slate-500`}>{formatDate(item.endTime)}</td>
            <td className={`${td} text-right`}>
              <div className="flex justify-end gap-2">
                {item.active && (
                  <button
                    onClick={() => onFeature(item)}
                    title="Licitatia saptamanii"
                    className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                  >
                    <Icon name="trophy" size={14} /> Saptamana
                  </button>
                )}
                {item.active && (
                  <button
                    onClick={() => onClose(item)}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 hover:bg-amber-50"
                  >
                    Inchide
                  </button>
                )}
                <button
                  onClick={() => onDelete(item)}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600 ring-1 ring-red-200 hover:bg-red-50"
                >
                  Sterge
                </button>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function UsersTable({ users, onToggleBlock }) {
  return (
    <table className="min-w-full divide-y divide-slate-100">
      <thead className="bg-slate-50">
        <tr>
          <th className={th}>Id</th>
          <th className={th}>Username</th>
          <th className={th}>Email</th>
          <th className={th}>Inscris</th>
          <th className={th}>Obiecte</th>
          <th className={th}>Oferte</th>
          <th className={th} />
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {users.map((user) => (
          <tr key={user.id} className="hover:bg-slate-50">
            <td className={`${td} text-slate-400`}>{user.id}</td>
            <td className={`${td} font-medium text-slate-900`}>
              {user.username} {user.admin && <Badge tone="indigo">Admin</Badge>}{' '}
              {user.blocked && <Badge tone="red">Blocat</Badge>}
            </td>
            <td className={td}>{user.email}</td>
            <td className={`${td} text-slate-500`}>{formatDate(user.createdAt)}</td>
            <td className={td}>{user.itemsCount}</td>
            <td className={td}>{user.bidsCount}</td>
            <td className={`${td} text-right`}>
              {!user.admin && (
                <button
                  type="button"
                  onClick={() => onToggleBlock(user)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ${
                    user.blocked ? 'text-emerald-700 ring-emerald-200 hover:bg-emerald-50' : 'text-red-600 ring-red-200 hover:bg-red-50'
                  }`}
                >
                  {user.blocked ? 'Deblocheaza' : 'Blocheaza'}
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const REASONS = {
  FRAUD: 'Posibila inselatorie',
  PROHIBITED: 'Obiect interzis',
  WRONG_CATEGORY: 'Categorie gresita',
  OFFENSIVE: 'Continut ofensator',
  OTHER: 'Altceva',
}

// Open reports: look at the item, then dismiss the report or delete the item
function ReportsTable({ reports, onDismiss, onDeleteItem }) {
  return (
    <>
      <AiModerationStatus />
      {reports.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-slate-500">Nicio raportare deschisa.</p>
      ) : (
        <ReportList reports={reports} onDismiss={onDismiss} onDeleteItem={onDeleteItem} />
      )}
    </>
  )
}

// Whether the AI moderation runs (ANTHROPIC_API_KEY) and how many new listings it still has to check
function AiModerationStatus() {
  const [status, setStatus] = useState(null)
  useEffect(() => {
    api('/admin/ai')
      .then(setStatus)
      .catch(() => {})
  }, [])
  if (!status) return null
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-violet-50/60 px-6 py-3 text-sm text-slate-700">
      <Icon name="sparkles" size={18} />
      <b>Moderare AI:</b>
      {status.enabled ? (
        <>
          activa · Claude verifica fiecare anunt nou si il semnaleaza aici daca pare suspect
          {status.pendingListings > 0 && <span className="text-slate-500">· {status.pendingListings} in asteptare</span>}
        </>
      ) : (
        <span className="text-slate-500">inactiva (pune ANTHROPIC_API_KEY in Render ca sa o pornesti)</span>
      )}
    </div>
  )
}

function ReportList({ reports, onDismiss, onDeleteItem }) {
  return (
    <ul className="divide-y divide-slate-100">
      {reports.map((report) => (
        <li key={report.id} className={`flex flex-wrap items-center justify-between gap-3 px-6 py-4 ${report.source === 'AI' ? 'bg-violet-50/40' : ''}`}>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
              <Icon name={report.source === 'AI' ? 'sparkles' : 'flag'} size={18} />
              <Link to={`/items/${report.itemId}`} className="truncate hover:underline">
                {report.itemName}
              </Link>
              <Badge tone="red">{REASONS[report.reason] ?? report.reason}</Badge>
              {report.source === 'AI' && <Badge tone="indigo">Semnalat de AI</Badge>}
            </p>
            <p className="mt-0.5 text-sm text-slate-500">
              de la {report.reporter} · {formatDate(report.createdAt)}
              {report.details && <> · „{report.details}”</>}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => onDismiss(report)} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
              Respinge
            </button>
            <button type="button" onClick={() => onDeleteItem(report)} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-red-600 ring-1 ring-red-200 hover:bg-red-50">
              Sterge obiectul
            </button>
          </div>
        </li>
      ))}
    </ul>
  )
}

// SMTP status and a "send test email" button (to check the Brevo settings after setting them in Render)
function EmailPanel() {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState({ ok: true, text: '' })

  useEffect(() => {
    api('/admin/email')
      .then(setStatus)
      .catch(() => setStatus(null))
  }, [])

  async function sendTest() {
    setBusy(true)
    setResult({ ok: true, text: '' })
    try {
      const data = await api('/admin/email/test', { method: 'POST' })
      setResult({ ok: true, text: data.mesaj })
    } catch (err) {
      setResult({ ok: false, text: err.message })
    } finally {
      setBusy(false)
    }
  }

  if (!status) return null
  return (
    <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-white/80 p-5 ring-1 ring-slate-200 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="flex items-center gap-2 font-semibold text-slate-900">
          <Icon name="mail" size={22} /> Email
          <Badge tone={status.configured ? 'green' : 'amber'}>{status.configured ? 'Configurat' : 'Neconfigurat'}</Badge>
        </p>
        <p className="mt-0.5 text-sm text-slate-600">
          {status.configured
            ? `Emailurile pleaca de la ${status.from}. Trimite un email de test catre adresa ta ca sa verifici setarile.`
            : 'Emailurile doar se scriu in log. Pune MAIL_HOST, MAIL_PORT, MAIL_USERNAME, MAIL_PASSWORD si MAIL_FROM in Render (de exemplu de la Brevo).'}
        </p>
        {result.text && <p className={`mt-1 text-sm font-medium ${result.ok ? 'text-emerald-700' : 'text-red-600'}`}>{result.text}</p>}
      </div>
      {status.configured && (
        <Button variant="secondary" loading={busy} onClick={sendTest} className="shrink-0">
          Trimite email de test
        </Button>
      )}
    </div>
  )
}

const BULK_TOTAL = 1000
const BULK_BATCH = 50

// Date demo pentru prezentari: umple site-ul cu obiecte, poze si oferte realiste (si le sterge la loc)
function DemoDataPanel({ onChange }) {
  const [exists, setExists] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')
  const [failure, setFailure] = useState('')

  useEffect(() => {
    api('/admin/demo-data')
      .then((data) => setExists(data.exists))
      .catch(() => setExists(null))
  }, [])

  async function run(method, bulk = false) {
    if (method === 'DELETE' && !window.confirm('Stergi toate obiectele si utilizatorii demo (inclusiv catalogul pe o luna)?')) return
    setBusy(true)
    setFailure('')
    setResult('')
    try {
      if (method === 'DELETE') {
        // The server deletes in batches (short transactions on the free hosting): repeat until nothing is left
        let deleted = 0
        let step
        do {
          step = await api('/admin/demo-data?batch=300', { method })
          deleted += step.items
          if (step.remaining > 0) setResult(`Se sterg datele demo... mai sunt ${step.remaining} obiecte.`)
        } while (step.remaining > 0)
        setExists(false)
        setResult(`Gata: ${deleted} obiecte demo sterse.`)
        onChange()
        return
      }
      if (bulk) {
        // The monthly catalog: 1000 listings, 50 at a time (one big transaction ran the free hosting out of memory);
        // the server puts each one where the site has the fewest (subcategory, end day of the next 30, county), so the
        // batches - and next month's press - fill the gaps evenly. A batch that fails (a restart, a slow moment) is
        // tried once more before giving up, so a long run isn't lost to one blip
        let added = 0
        const batch = () => api(`/admin/demo-data/month?count=${BULK_BATCH}`, { method })
        while (added < BULK_TOTAL) {
          const step = await batch().catch(() => new Promise((resolve) => setTimeout(resolve, 3000)).then(batch))
          if (!step.items) break
          added += step.items
          setExists(true)
          setResult(`Se adauga produsele... ${added} din ${BULK_TOTAL}.`)
        }
        setResult(`Gata: ${added} produse adaugate, cu final in urmatoarele 30 de zile.`)
        onChange()
        return
      }
      const data = await api('/admin/demo-data', { method })
      setExists(data.exists)
      setResult(
        data.exists ? `Gata: ${data.items} obiecte demo create.` : `Gata: ${data.items} obiecte demo sterse.`,
      )
      onChange()
    } catch (err) {
      setFailure(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (exists === null) return null
  return (
    <div className="mt-6 flex flex-col gap-3 rounded-2xl bg-gradient-to-r from-indigo-50 to-fuchsia-50 p-5 ring-1 ring-indigo-100 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="flex items-center gap-2 font-semibold text-slate-900">
          <Icon name="clapper" size={22} /> Date demo pentru prezentare
        </p>
        <p className="mt-0.5 text-sm text-slate-600">
          Peste 100 de obiecte (cate 10+ in fiecare categorie), cu poze, descrieri, oferte de-a lungul a 2 zile, licitatii
          olandeze si programate, cateva vanzari, reduceri de sezon, licitatii live, intrebari si comentarii. Si contul tau
          primeste activitate: obiecte puse la vanzare, licitatii conduse si pierdute, comenzi in fiecare etapa, chat,
          urmariri, o colectie si notificari (la stergere dispar si ele, iar banii iti revin). Utilizatorii au numele
          „demo_...” si nu se poate intra in contul lor. „Catalog pe o luna” adauga 1000 de produse in toate categoriile,
          subcategoriile si judetele, cu finalul impartit egal pe urmatoarele 30 de zile (cam 33 pe zi, seara intre 20 si 21),
          cate 50 pe rand (dureaza cateva minute). Apasa-l o data pe luna: completeaza zilele si subcategoriile cu cele mai
          putine licitatii. Pozele sunt comune, ca sa nu umple baza de date.
        </p>
        {result && <p className="mt-1 text-sm font-medium text-emerald-700">{result}</p>}
        {failure && <p className="mt-1 text-sm font-medium text-red-600">{failure}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button variant="secondary" loading={busy} onClick={() => run('POST', true)}>
          Catalog pe o luna: +1000 produse
        </Button>
        {exists ? (
          <Button variant="secondary" loading={busy} onClick={() => run('DELETE')}>
            Sterge datele demo
          </Button>
        ) : (
          <Button loading={busy} onClick={() => run('POST')}>
            Genereaza date demo
          </Button>
        )}
      </div>
    </div>
  )
}
