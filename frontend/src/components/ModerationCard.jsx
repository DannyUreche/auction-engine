import { useEffect, useState } from 'react'
import { api, formatDate } from '../api.js'
import { Icon } from './icons.jsx'
import { groundLabel } from './ModerationDialog.jsx'
import { Alert, Card } from './ui.jsx'

const STATUS = { PENDING: 'Contestatie in analiza', UPHELD: 'Contestatie respinsa', REVERSED: 'Contestatie admisa' }

// Account settings: the moderation decisions about me, with their reasons, and the appeal form (DSA art. 17/20).
// Hidden when there are none.
export default function ModerationCard() {
  const [decisions, setDecisions] = useState([])
  const [texts, setTexts] = useState({})
  const [error, setError] = useState('')

  const load = () =>
    api('/users/me/moderation')
      .then(setDecisions)
      .catch(() => setDecisions([]))
  useEffect(() => {
    load()
  }, [])

  if (decisions.length === 0) return null

  async function appeal(decision) {
    setError('')
    try {
      await api(`/moderation/${decision.id}/appeal`, { method: 'POST', body: { text: texts[decision.id] ?? '' } })
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <Card>
      <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <Icon name="shield" size={24} /> Decizii de moderare
      </h2>
      <p className="mt-1 text-sm text-slate-500">Deciziile administratorilor care te privesc, cu motivarea lor. Le poti contesta o data, in 6 luni.</p>
      <ul className="mt-4 space-y-3">
        {decisions.map((decision) => (
          <li key={decision.id} className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
            <p className="font-medium text-slate-900">
              {decision.action === 'ACCOUNT_BLOCKED' ? 'Contul a fost blocat' : `Anuntul „${decision.itemName}” a fost eliminat`}
              <span className="font-normal text-slate-500"> · {formatDate(decision.createdAt)}</span>
            </p>
            <p className="mt-1 text-sm text-slate-700">
              <b>{groundLabel(decision.ground)}:</b> {decision.explanation}
              {decision.detectedByAi && <span className="text-slate-500"> (semnalat initial de moderarea automata, decis de un administrator)</span>}
            </p>
            {decision.appealStatus ? (
              <p className="mt-2 text-sm">
                <b className={decision.appealStatus === 'REVERSED' ? 'text-emerald-700' : decision.appealStatus === 'UPHELD' ? 'text-rose-700' : 'text-amber-800'}>
                  {STATUS[decision.appealStatus]}
                </b>
                {decision.appealReply && <span className="text-slate-600"> - {decision.appealReply}</span>}
              </p>
            ) : (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  value={texts[decision.id] ?? ''}
                  onChange={(e) => setTexts({ ...texts, [decision.id]: e.target.value })}
                  maxLength={2000}
                  placeholder="De ce nu esti de acord? (minim 20 de caractere)"
                  className="flex-1 rounded-xl border-0 bg-white px-3 py-2 text-sm shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={(texts[decision.id] ?? '').trim().length < 20}
                  onClick={() => appeal(decision)}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  Contesta
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </Card>
  )
}
