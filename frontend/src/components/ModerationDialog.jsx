import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './icons.jsx'

export const GROUNDS = [
  ['PROHIBITED', 'Obiect interzis'],
  ['FRAUD', 'Frauda sau inselaciune'],
  ['WRONG_CATEGORY', 'Categorie sau descriere inselatoare'],
  ['OFFENSIVE', 'Continut ofensator'],
  ['OTHER', 'Incalcarea termenilor de utilizare'],
]
export const groundLabel = (code) => GROUNDS.find(([key]) => key === code)?.[1] ?? code

// Statement of reasons (DSA art. 17): before removing an item or blocking an account the admin picks the ground
// and writes the explanation the user will receive. useModerationDialog().ask(...) resolves with it, or null.
export function useModerationDialog() {
  const [request, setRequest] = useState(null)
  const ask = (title, defaults = {}) => new Promise((resolve) => setRequest({ title, defaults, resolve }))
  const dialog =
    request &&
    createPortal(
      <Dialog
        {...request}
        onClose={(value) => {
          request.resolve(value)
          setRequest(null)
        }}
      />,
      document.body,
    )
  return { ask, dialog }
}

function Dialog({ title, defaults, onClose }) {
  const [ground, setGround] = useState(defaults.ground ?? 'OTHER')
  const [explanation, setExplanation] = useState(defaults.explanation ?? '')
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => onClose(null)}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          onClose({ ground, explanation })
        }}
        className="animate-fade-up w-full max-w-lg space-y-4 rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-slate-200"
      >
        <p className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Icon name="shield" size={22} /> {title}
        </p>
        <p className="text-sm text-slate-600">
          Utilizatorul primeste motivarea (notificare si email) si o poate contesta. Scrie concret ce regula a fost incalcata.
        </p>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Temei</span>
          <select
            value={ground}
            onChange={(e) => setGround(e.target.value)}
            className="w-full rounded-xl border-0 bg-white px-3 py-2.5 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
          >
            {GROUNDS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Explicatie pentru utilizator</span>
          <textarea
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            rows={4}
            maxLength={2000}
            required
            minLength={10}
            className="block w-full rounded-xl border-0 bg-white px-3 py-2 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => onClose(null)} className="rounded-xl px-4 py-2 font-semibold text-slate-600 hover:text-slate-900">
            Renunta
          </button>
          <button
            type="submit"
            disabled={explanation.trim().length < 10}
            className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-rose-500 disabled:opacity-50"
          >
            Confirma decizia
          </button>
        </div>
      </form>
    </div>
  )
}
