import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, formatDate } from '../api.js'
import { THEMES, themeOf } from '../campaigns.js'
import { Icon } from './icons.jsx'
import { Alert, Loading } from './ui.jsx'

const THEME_LABELS = {
  CUSTOM: 'Personalizata',
  BLACK_FRIDAY: 'Black Friday',
  CHRISTMAS: 'Craciun',
  EASTER: 'Paste',
  VALENTINE: 'Valentine',
  WOMEN_DAY: '8 Martie',
  CHILDREN_DAY: '1 Iunie',
  BACK_TO_SCHOOL: 'Scoala',
}

// Admin tab "Campanii": the calendar ones are created automatically every year; here the admin adds a custom campaign
// (e.g. a summer sale) or removes one (discounted prices go back first)
export default function CampaignsAdmin() {
  const [campaigns, setCampaigns] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ name: '', theme: 'CUSTOM', description: '', startsAt: '', endsAt: '', maxDiscount: 40 })

  const load = () =>
    api('/campaigns')
      .then(setCampaigns)
      .catch((err) => setError(err.message))
  useEffect(() => {
    load()
  }, [])

  async function act(promise) {
    setError('')
    try {
      await promise
      await load()
      return true
    } catch (err) {
      setError(err.message)
      return false
    }
  }

  // datetime-local is the admin's local time; the API wants UTC without a zone (like every date in the app)
  const utc = (local) => new Date(local).toISOString().slice(0, 19)

  if (!campaigns) return error ? <Alert>{error}</Alert> : <Loading />
  const field = 'w-full rounded-xl border-0 bg-white px-3 py-2 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none'
  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-600">
        Campaniile din calendar (Valentine, 8 Martie, Paste, 1 Iunie, scoala, Black Friday, Craciun) se creeaza singure pentru anul curent si
        urmatorul. Vanzatorii isi inscriu obiectele din pagina obiectului.
      </p>
      {error && <Alert>{error}</Alert>}
      <div className="space-y-2">
        {campaigns.map((c) => {
          const theme = themeOf(c.theme)
          return (
            <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/85 p-3 shadow-sm ring-1 ring-slate-200/80">
              <span className={`grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br ${theme.badge}`}>
                <Icon name={theme.icon} size={18} mono />
              </span>
              <div className="min-w-0 flex-1">
                <Link to={`/campanii/${c.slug}`} className="font-semibold text-slate-900 hover:text-indigo-700">
                  {c.name}
                </Link>
                <p className="text-xs text-slate-600">
                  {formatDate(c.startsAt)} - {formatDate(c.endsAt)} · max -{c.maxDiscount}% · {c.items} obiecte · {c.automatic ? 'din calendar' : 'personalizata'}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  c.state === 'RUNNING' ? 'bg-emerald-100 text-emerald-800' : c.state === 'UPCOMING' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {c.state === 'RUNNING' ? 'acum' : c.state === 'UPCOMING' ? 'programata' : 'incheiata'}
              </span>
              <button
                type="button"
                onClick={() => window.confirm(`Stergi campania „${c.name}”? Preturile reduse revin la normal.`) && act(api(`/admin/campaigns/${c.id}`, { method: 'DELETE' }))}
                className="rounded-lg px-3 py-1 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
              >
                Sterge
              </button>
            </div>
          )
        })}
      </div>

      <form
        className="grid gap-3 rounded-2xl bg-white/85 p-5 shadow-sm ring-1 ring-slate-200/80 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault()
          const ok = await act(
            api('/admin/campaigns', { method: 'POST', body: { ...form, startsAt: utc(form.startsAt), endsAt: utc(form.endsAt), maxDiscount: Number(form.maxDiscount) } }),
          )
          if (ok) setForm({ ...form, name: '', description: '' })
        }}
      >
        <p className="font-semibold text-slate-900 sm:col-span-2">Campanie noua</p>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Nume</span>
          <input required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Tema</span>
          <select value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value })} className={field}>
            {Object.keys(THEMES).map((key) => (
              <option key={key} value={key}>
                {THEME_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium text-slate-700">Descriere</span>
          <input maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={field} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Incepe</span>
          <input required type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} className={field} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Se termina</span>
          <input required type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} className={field} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Reducere maxima (%)</span>
          <input type="number" min={5} max={90} value={form.maxDiscount} onChange={(e) => setForm({ ...form, maxDiscount: e.target.value })} className={field} />
        </label>
        <div className="flex items-end justify-end">
          <button type="submit" className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500">
            Creeaza campania
          </button>
        </div>
      </form>
    </div>
  )
}
