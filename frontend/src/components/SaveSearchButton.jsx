import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { useCategories, useCategoryTree } from '../categories.js'
import { useT } from '../i18n.jsx'
import { describeSearch, hasCriteria, searchFilters, suggestName } from '../savedSearches.js'
import { Icon } from './icons.jsx'

// "Salveaza cautarea": keeps every filter of the current search with a name (account > Cautari salvate), optionally
// with a notification when a new matching auction appears. Visitors go to the login page first.
export default function SaveSearchButton({ filters, className = '' }) {
  const { user } = useAuth()
  const t = useT()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)
  const key = JSON.stringify(searchFilters(filters))

  // another search: it isn't saved yet
  useEffect(() => setSaved(false), [key])

  if (!hasCriteria(filters)) return null

  function click() {
    if (!user) navigate('/login', { state: { from: location.pathname + location.search } })
    else setOpen(true)
  }

  return (
    <>
      {saved ? (
        <Link
          to="/account?tab=alerts"
          className={`inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-500 ${className}`}
        >
          <Icon name="tagCheck" size={16} mono /> {t('Cautare salvata')}
        </Link>
      ) : (
        <button
          type="button"
          onClick={click}
          className={`inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white shadow-md shadow-violet-500/25 transition hover:bg-violet-500 ${className}`}
        >
          <Icon name="bookmark" size={16} mono /> {t('Salveaza cautarea')}
        </button>
      )}
      {open &&
        createPortal(
          <SaveDialog
            filters={filters}
            onClose={() => setOpen(false)}
            onSaved={() => {
              setSaved(true)
              setOpen(false)
            }}
          />,
          document.body,
        )}
    </>
  )
}

function SaveDialog({ filters, onClose, onSaved }) {
  const t = useT()
  const categories = useCategories()
  const tree = useCategoryTree()
  const titleId = useId()
  const input = useRef(null)
  const [name, setName] = useState('')
  const [edited, setEdited] = useState(false)
  const [notifications, setNotifications] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const labels = describeSearch(filters, { categories, tree })
  const suggested = suggestName(filters, { categories, tree })

  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/alerts', { method: 'POST', body: { name: (edited ? name : suggested).trim(), filters: searchFilters(filters), notifications } })
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={save}
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200"
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
          <Icon name="bookmark" size={26} />
          <p id={titleId} className="min-w-0 flex-1 font-bold text-slate-900">
            {t('Salveaza cautarea')}
          </p>
          <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-xl text-slate-500 hover:bg-slate-100" aria-label={t('Inchide')}>
            ×
          </button>
        </div>
        <div className="space-y-4 px-5 py-4">
          <div className="flex flex-wrap gap-1.5">
            {labels.map((label) => (
              <span key={label} className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-indigo-100">
                {label}
              </span>
            ))}
          </div>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">{t('Nume')}</span>
            <input
              ref={input}
              value={edited ? name : suggested}
              onChange={(e) => {
                setEdited(true)
                setName(e.target.value)
              }}
              maxLength={80}
              className="mt-1 w-full rounded-xl bg-white px-3 py-2 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </label>
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={notifications} onChange={(e) => setNotifications(e.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-600" />
            <span className="text-sm">
              <span className="font-medium text-slate-900">{t('Anunta-ma cand apare o licitatie noua')}</span>
              <span className="block text-slate-600">{t('O notificare (si push, daca le-ai activat) pentru fiecare licitatie noua care se potriveste.')}</span>
            </span>
          </label>
          {error && <p className="text-sm font-medium text-red-600">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            {t('Renunta')}
          </button>
          <button type="submit" disabled={busy} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60">
            {busy ? t('Se salveaza...') : t('Salveaza')}
          </button>
        </div>
      </form>
    </div>
  )
}
