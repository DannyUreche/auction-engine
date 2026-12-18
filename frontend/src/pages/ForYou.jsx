import { useEffect, useState } from 'react'
import { api } from '../api.js'
import ItemCard from '../components/ItemCard.jsx'
import { FeedReason, InterestChips } from '../components/Recommendations.jsx'
import { Icon } from '../components/icons.jsx'
import { Alert, EmptyState, Loading } from '../components/ui.jsx'

const PAGE = 12

// /pentru-tine (logged in): the whole personal feed, 12 at a time, with the detected interests and a way to forget
// the view history the feed learns from
export default function ForYou() {
  const [feed, setFeed] = useState(null)
  const [items, setItems] = useState([])
  const [page, setPage] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(nextPage) {
    setBusy(true)
    try {
      const data = await api(`/feed?page=${nextPage}&size=${PAGE}`)
      setFeed(data)
      setItems((current) => (nextPage === 0 ? data.items : [...current, ...data.items]))
      setPage(nextPage)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    load(0)
  }, [])

  async function clearHistory() {
    if (!window.confirm('Stergi istoricul de vizualizari? Recomandarile o iau de la capat (licitarile si obiectele urmarite raman).')) return
    await api('/feed/history', { method: 'DELETE' }).catch((err) => setError(err.message))
    load(0)
  }

  if (!feed) return error ? <Alert>{error}</Alert> : <Loading />
  return (
    <div className="space-y-6">
      <section className="stay-dark relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-indigo-900 to-fuchsia-900 px-6 py-8 text-white shadow-xl sm:px-10">
        <div className="pointer-events-none absolute -top-20 -right-10 h-64 w-64 rounded-full bg-fuchsia-500/25 blur-3xl" />
        <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.2em] text-indigo-200 uppercase">
          <Icon name="sparkles" size={18} /> Recomandari personale
        </p>
        <h1 className="mt-2 text-3xl font-black">Pentru tine</h1>
        <p className="mt-2 max-w-2xl text-indigo-100">
          Lista invata din ce deschizi (si cat stai pe pagina), ce urmaresti, unde licitezi si ce cumperi; interesele vechi conteaza tot mai
          putin (la jumatate dupa o saptamana). Din cand in cand iti aratam si ceva nou, ca sa nu vezi mereu acelasi lucru
        </p>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {feed.personalized ? (
          <InterestChips feed={feed} />
        ) : (
          <p className="text-sm text-slate-600">Inca nu stim ce iti place: deocamdata vezi licitatiile populare. Deschide cateva obiecte si revino.</p>
        )}
        <button type="button" onClick={clearHistory} className="text-sm font-semibold text-slate-600 hover:text-rose-700">
          Sterge istoricul de vizualizari
        </button>
      </div>
      {error && <Alert>{error}</Alert>}

      {items.length === 0 ? (
        <EmptyState title="Nicio licitatie de recomandat">Revino cand apar licitatii noi.</EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-4 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {items.map((entry, index) => (
            <ItemCard key={entry.item.id} item={entry.item} index={index % PAGE} extra={<FeedReason entry={entry} />} />
          ))}
        </div>
      )}
      {items.length < feed.total && (
        <div className="text-center">
          <button
            type="button"
            disabled={busy}
            onClick={() => load(page + 1)}
            className="rounded-xl bg-white px-5 py-2.5 font-semibold text-slate-800 shadow-sm ring-1 ring-slate-300 hover:ring-indigo-400 disabled:opacity-50"
          >
            {busy ? 'Se incarca...' : 'Incarca mai multe'}
          </button>
        </div>
      )}
    </div>
  )
}
