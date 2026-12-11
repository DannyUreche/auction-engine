import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router'
import { api } from '../api.js'
import { useT } from '../i18n.jsx'
import { Icon } from './icons.jsx'

const KINDS = [
  ['BUG', 'Ceva nu merge', 'bolt'],
  ['IDEA', 'Am o idee', 'sparkles'],
  ['PRAISE', 'Imi place', 'heart'],
  ['OTHER', 'Altceva', 'chat'],
]

// Pilot: a small "Feedback" button in the bottom-left corner of every page. The message goes to the admin "Pilot" tab
// with the page it was sent from and the browser family (no email, no full user agent). Works without an account.
export default function FeedbackButton() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  // The live show stage is a full-screen experience; the button would cover the quick bids
  if (/^\/live\/\d+/.test(pathname)) return null
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('Feedback')}
        className="fixed bottom-4 left-4 z-30 max-sm:hidden inline-flex items-center gap-2 rounded-full bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-lg ring-1 ring-slate-300 transition hover:-translate-y-0.5 hover:ring-indigo-400"
      >
        <Icon name="chat" size={18} mono />
        <span className="hidden sm:inline">{t('Feedback')}</span>
      </button>
      {open && createPortal(<FeedbackDialog path={pathname} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

// Exported for the Feedback card on /despre (the floating button is hidden on phones, where it covered the page)
export function FeedbackDialog({ path, onClose }) {
  const t = useT()
  const [kind, setKind] = useState('BUG')
  const [rating, setRating] = useState(null)
  const [message, setMessage] = useState('')
  const [state, setState] = useState('idle') // idle | sending | sent
  const [error, setError] = useState('')
  const textRef = useRef(null)

  useEffect(() => {
    textRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function send(e) {
    e.preventDefault()
    setState('sending')
    setError('')
    try {
      await api('/feedback', { method: 'POST', body: { kind, rating, message, path } })
      setState('sent')
    } catch (err) {
      setError(err.message)
      setState('idle')
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('Trimite feedback')}
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-slate-200"
      >
        {state === 'sent' ? (
          <div className="space-y-4 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-100">
              <Icon name="tagCheck" size={30} />
            </span>
            <p className="text-lg font-bold text-slate-900">{t('Multumim!')}</p>
            <p className="text-sm text-slate-600">{t('Am primit mesajul. Il citim si il folosim ca sa imbunatatim aplicatia.')}</p>
            <button type="button" onClick={onClose} className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white shadow-sm hover:bg-indigo-500">
              {t('Inchide')}
            </button>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-4">
            <div>
              <p className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Icon name="chat" size={22} /> {t('Trimite feedback')}
              </p>
              <p className="mt-1 text-sm text-slate-600">{t('Testam aplicatia cu utilizatori reali. Orice observatie ne ajuta.')}</p>
            </div>

            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">{t('Despre ce e vorba?')}</legend>
              <div className="grid grid-cols-2 gap-2">
                {KINDS.map(([key, label, icon]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={kind === key}
                    onClick={() => setKind(key)}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ring-1 transition ${
                      kind === key ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 shadow-sm ring-slate-300 hover:ring-indigo-400'
                    }`}
                  >
                    <Icon name={icon} size={18} mono /> {t(label)}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">{t('Cum ti se pare aplicatia? (optional)')}</legend>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-label={`${n} ${t('din 5')}`}
                    aria-pressed={rating === n}
                    onClick={() => setRating(rating === n ? null : n)}
                    className={`grid h-10 w-10 place-items-center rounded-xl text-xl transition ${
                      rating != null && n <= rating ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'
                    }`}
                  >
                    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true">
                      <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z" />
                    </svg>
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">{t('Mesajul tau')}</span>
              <textarea
                ref={textRef}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={4}
                maxLength={2000}
                required
                placeholder={kind === 'BUG' ? t('Ce ai incercat sa faci si ce s-a intamplat?') : t('Scrie aici...')}
                className="block w-full rounded-xl border-0 bg-white px-3 py-2 shadow-sm ring-1 ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </label>
            <p className="text-xs text-slate-600">
              {t('Trimitem si pagina')} ({path}) {t('si tipul de browser, ca sa putem reproduce problema.')}
            </p>
            {error && <p className="text-sm text-rose-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 font-semibold text-slate-600 hover:text-slate-900">
                {t('Renunta')}
              </button>
              <button
                type="submit"
                disabled={state === 'sending' || message.trim().length < 3}
                className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {state === 'sending' ? t('Trimit...') : t('Trimite')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
