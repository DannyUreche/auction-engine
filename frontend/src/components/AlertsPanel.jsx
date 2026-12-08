import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { useCategories, useCategoryTree } from '../categories.js'
import { describeSearch, searchLink } from '../savedSearches.js'
import { Icon } from './icons.jsx'
import { Link } from 'react-router'
import FollowButton from './FollowButton.jsx'
import { Alert, Card, EmptyState, Loading } from './ui.jsx'

// Account tab: the user's saved searches (made with "Salveaza cautarea" on the search page or the home page):
// open one with all its filters, rename it, turn its notifications on/off, delete it
export default function AlertsPanel() {
  const categories = useCategories()
  const tree = useCategoryTree()
  const [searches, setSearches] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api('/alerts')
      .then(setSearches)
      .catch((err) => setError(err.message))
  }, [])

  async function update(id, change) {
    setError('')
    const before = searches.find((s) => s.id === id)
    // the switch moves at once; back if the server refuses
    setSearches((current) => current.map((s) => (s.id === id ? { ...s, ...change } : s)))
    try {
      const saved = await api(`/alerts/${id}`, { method: 'PUT', body: change })
      setSearches((current) => current.map((s) => (s.id === id ? { ...s, name: saved.name, notifications: saved.notifications } : s)))
      return true
    } catch (err) {
      setSearches((current) => current.map((s) => (s.id === id ? before : s)))
      setError(err.message)
      return false
    }
  }

  async function remove(id) {
    setError('')
    try {
      await api(`/alerts/${id}`, { method: 'DELETE' })
      setSearches((current) => current.filter((s) => s.id !== id))
    } catch (err) {
      setError(err.message)
    }
  }

  if (!searches) return error ? <Alert>{error}</Alert> : <Loading />
  return (
    <div className="space-y-4">
      <FollowedSellers />
      <p className="text-sm text-slate-600">
        Salveaza o cautare cu toate filtrele ei din pagina{' '}
        <Link to="/cauta" className="font-medium text-indigo-700 hover:underline">
          Cauta
        </Link>{' '}
        sau din filtrele de pe prima pagina, cu butonul „Salveaza cautarea”. O redeschizi de aici dintr-un click si, daca vrei,
        primesti o notificare (si push, daca le-ai activat) cand apare o licitatie noua care se potriveste. Maxim 10.
      </p>
      <Alert>{error}</Alert>
      {searches.length === 0 ? (
        <EmptyState title="Nicio cautare salvata">Cauta ceva, alege filtrele si apasa „Salveaza cautarea”.</EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {searches.map((search) => (
            <SavedSearchCard
              key={search.id}
              search={search}
              labels={describeSearch(search.filters, { categories, tree })}
              onUpdate={(change) => update(search.id, change)}
              onRemove={() => remove(search.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function SavedSearchCard({ search, labels, onUpdate, onRemove }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(search.name)

  async function rename(e) {
    e.preventDefault()
    if (await onUpdate({ name })) setEditing(false)
  }

  return (
    <Card className="flex flex-col gap-3 !p-4">
      <div className="flex items-start gap-2">
        <Icon name="bookmark" size={20} />
        {editing ? (
          <form onSubmit={rename} className="flex min-w-0 flex-1 gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              autoFocus
              aria-label="Numele cautarii"
              className="min-w-0 flex-1 rounded-lg bg-white px-2 py-1 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button type="submit" className="text-sm font-semibold text-indigo-700 hover:text-indigo-600">
              Gata
            </button>
          </form>
        ) : (
          <p className="min-w-0 flex-1 font-semibold break-words text-slate-900">{search.name}</p>
        )}
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} aria-label={`Redenumeste ${search.name}`} className="shrink-0 text-slate-500 hover:text-indigo-600">
            <Icon name="pencil" size={18} mono />
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {labels.map((label) => (
          <span key={label} className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-indigo-100">
            {label}
          </span>
        ))}
      </div>
      <p className="text-sm text-slate-600">
        {search.matches === 0 ? 'Nicio licitatie activa acum' : search.matches === 1 ? '1 licitatie activa acum' : `${search.matches} licitatii active acum`}
      </p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
        <button
          type="button"
          role="switch"
          aria-checked={search.notifications}
          onClick={() => onUpdate({ notifications: !search.notifications })}
          className="flex items-center gap-2 text-sm font-medium text-slate-700"
        >
          <span className={`relative h-5 w-9 rounded-full transition ${search.notifications ? 'bg-indigo-600' : 'bg-slate-300'}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${search.notifications ? 'left-[1.1rem]' : 'left-0.5'}`} />
          </span>
          Notificari
        </button>
        <span className="flex items-center gap-3">
          <button type="button" onClick={onRemove} className="text-sm font-semibold text-red-600 hover:text-red-500">
            Sterge
          </button>
          <Link to={searchLink(search.filters)} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500">
            Deschide cautarea
          </Link>
        </span>
      </div>
    </Card>
  )
}

// Sellers the user follows: a notification arrives when they list something new
function FollowedSellers() {
  const [sellers, setSellers] = useState(null)
  useEffect(() => {
    api('/users/me/following')
      .then(setSellers)
      .catch(() => setSellers([]))
  }, [])
  if (!sellers || sellers.length === 0) return null
  return (
    <Card>
      <h3 className="flex items-center gap-2 font-semibold text-slate-900">
        <Icon name="bell" size={20} /> Vanzatori urmariti
      </h3>
      <p className="mt-0.5 text-sm text-slate-500">Primesti o notificare cand pun ceva nou la licitatie.</p>
      <ul className="mt-3 divide-y divide-slate-100">
        {sellers.map((seller) => (
          <li key={seller.username} className="flex items-center justify-between gap-3 py-2.5">
            <Link to={`/users/${encodeURIComponent(seller.username)}`} className="flex min-w-0 items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-sm font-bold text-white">
                {seller.username[0]?.toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium text-slate-900 hover:text-indigo-600">{seller.username}</span>
                <span className="block text-xs text-slate-500">
                  {seller.activeItems} la licitatie · {seller.followers} urmaritori
                </span>
              </span>
            </Link>
            <FollowButton username={seller.username} compact />
          </li>
        ))}
      </ul>
    </Card>
  )
}
