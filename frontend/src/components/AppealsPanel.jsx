import { useEffect, useState } from 'react'
import { api, formatDate } from '../api.js'
import { groundLabel } from './ModerationDialog.jsx'
import { Alert, Loading } from './ui.jsx'

// Admin tab "Contestatii" (DSA art. 20): appeals against removals and blocks, oldest first; a human decides
export default function AppealsPanel() {
  const [appeals, setAppeals] = useState(null)
  const [replies, setReplies] = useState({})
  const [error, setError] = useState('')

  const load = () =>
    api('/admin/appeals')
      .then(setAppeals)
      .catch((err) => setError(err.message))
  useEffect(() => {
    load()
  }, [])

  async function resolve(decision, reverse) {
    try {
      await api(`/admin/appeals/${decision.id}`, { method: 'POST', body: { reverse, reply: replies[decision.id] ?? '' } })
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  if (!appeals) return error ? <Alert>{error}</Alert> : <Loading />
  return (
    <div className="space-y-3">
      {error && <Alert>{error}</Alert>}
      {appeals.length === 0 && <p className="rounded-2xl bg-white/85 p-8 text-center text-slate-500 ring-1 ring-slate-200/80">Nicio contestatie in asteptare.</p>}
      {appeals.map((decision) => (
        <div key={decision.id} className="rounded-2xl bg-white/85 p-4 shadow-sm ring-1 ring-amber-300">
          <p className="font-semibold text-slate-900">
            {decision.username} · {decision.action === 'ACCOUNT_BLOCKED' ? 'cont blocat' : `anunt eliminat: „${decision.itemName}”`}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Decizia din {formatDate(decision.createdAt)} · temei: <b>{groundLabel(decision.ground)}</b> · „{decision.explanation}”
          </p>
          <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
            Contestatie ({formatDate(decision.appealAt)}): „{decision.appealText}”
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              value={replies[decision.id] ?? ''}
              onChange={(e) => setReplies({ ...replies, [decision.id]: e.target.value })}
              placeholder="Raspunsul pentru utilizator"
              className="flex-1 rounded-xl border-0 bg-white px-3 py-2 text-sm shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
            <button type="button" onClick={() => resolve(decision, true)} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600">
              {decision.action === 'ACCOUNT_BLOCKED' ? 'Admite (deblocheaza)' : 'Admite'}
            </button>
            <button type="button" onClick={() => resolve(decision, false)} className="rounded-xl bg-slate-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-600">
              Respinge
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
