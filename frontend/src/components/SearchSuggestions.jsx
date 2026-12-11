import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { describeSearch } from '../savedSearches.js'
import { Icon } from './icons.jsx'

// Under the /cauta search field while it has focus (owner, 2026-12-11): the saved searches first, each with a button
// that removes it from the saved ones, then this browser's recent searches (searchHistory.js).
export default function SearchSuggestions({
  history,
  categories,
  tree,
  onPickQuery,
  onPickSaved,
  onForget,
  onClearHistory,
}) {
  const { user } = useAuth()
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!user) return
    api('/alerts')
      .then(setSaved)
      .catch(() => setSaved([]))
  }, [user])

  async function unsave(search) {
    setError('')
    setSaved((list) => list.filter((s) => s.id !== search.id))
    try {
      await api(`/alerts/${search.id}`, { method: 'DELETE' })
    } catch (err) {
      setSaved((list) => [search, ...list])
      setError(err.message)
    }
  }

  const hasSaved = saved?.length > 0
  if (!hasSaved && history.length === 0) return null
  const row = 'flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-indigo-50'
  const remove =
    'mr-2 grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600'

  return (
    // onMouseDown: keep the focus in the field, so picking a row doesn't close the list first
    <div
      onMouseDown={(event) => event.preventDefault()}
      className="absolute top-full right-0 left-0 z-40 mt-2 overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
    >
      <div className="menu-scroll max-h-[60vh] overflow-y-auto py-1">
        {hasSaved && (
          <>
            <p className="px-4 pt-2 pb-1 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
              Cautari salvate
            </p>
            {saved.map((search) => (
              <div key={search.id} className="flex items-center">
                <button type="button" onClick={() => onPickSaved(search.filters)} className={row}>
                  <Icon name="bookmark" size={18} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900">{search.name}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {describeSearch(search.filters, {
                        categories,
                        tree,
                      }).join(' · ')}
                    </span>
                  </span>
                  {search.matches > 0 && (
                    <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                      {search.matches}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => unsave(search)}
                  aria-label={`Sterge din salvate: ${search.name}`}
                  title="Sterge din salvate"
                  className={remove}
                >
                  ✕
                </button>
              </div>
            ))}
            {error && <p className="px-4 py-1 text-xs font-medium text-rose-700">{error}</p>}
          </>
        )}
        {history.length > 0 && (
          <>
            <div
              className={`flex items-center justify-between px-4 pt-2 pb-1 ${hasSaved ? 'mt-1 border-t border-slate-100' : ''}`}
            >
              <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">Cautari recente</p>
              <button
                type="button"
                onClick={onClearHistory}
                className="text-xs font-semibold text-slate-500 hover:text-rose-600"
              >
                Sterge istoricul
              </button>
            </div>
            {history.map((q) => (
              <div key={q} className="flex items-center">
                <button type="button" onClick={() => onPickQuery(q)} className={row}>
                  <Icon name="hourglass" size={18} />
                  <span className="truncate">{q}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onForget(q)}
                  aria-label={`Sterge din istoric: ${q}`}
                  title="Sterge din istoric"
                  className={remove}
                >
                  ✕
                </button>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
