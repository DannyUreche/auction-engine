import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { api } from '../api.js'
import { FeedbackDialog } from '../components/FeedbackButton.jsx'
import { useAuth } from '../auth.jsx'
import { Icon } from '../components/icons.jsx'

// "Contact si ajutor" (page /ajutor): Contact form, Feedback and FAQ cards (on phones the floating Feedback button is
// hidden; the Profil menu and the footer link here). The Contact card For now it reuses the feedback endpoint
// (POST /api/feedback, kind OTHER, the text starts with "[Contact · topic]"), so it shows up in the admin "Pilot" tab.

const TOPICS = ['Problema cu o comanda', 'Plata sau portofel', 'Contul meu', 'Un anunt sau un utilizator', 'Altceva']

function ContactCard() {
  const { user } = useAuth()
  const [topic, setTopic] = useState(TOPICS[0])
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [state, setState] = useState('idle') // idle | sending | sent
  const [error, setError] = useState('')

  async function send(event) {
    event.preventDefault()
    setError('')
    if (message.trim().length < 10) return setError('Descrie problema in cel putin 10 caractere.')
    if (!user && !/^\S+@\S+\.\S+$/.test(email)) return setError('Lasa o adresa de email ca sa-ti putem raspunde.')
    setState('sending')
    try {
      const replyTo = user ? `cont ${user.username}` : email.trim()
      await api('/feedback', {
        method: 'POST',
        auth: Boolean(user),
        body: { kind: 'OTHER', message: `[Contact · ${topic}] (raspuns catre: ${replyTo})\n${message.trim()}`.slice(0, 2000), path: '/despre' },
      })
      setState('sent')
    } catch (err) {
      setError(err.message)
      setState('idle')
    }
  }

  return (
    <section id="contact" className="scroll-mt-24 lg:col-span-2">
      <div className="grid h-full gap-6 overflow-hidden rounded-3xl bg-white/85 p-6 ring-1 ring-slate-200/80 backdrop-blur sm:p-8 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <Icon name="mail" size={40} />
          <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">Contact</h2>
          <p className="mt-2 text-sm text-slate-600">
            Ai o problema cu o comanda, o plata sau contul tau? Scrie-ne aici: mesajul ajunge direct la administrator.
          </p>
          <ul className="mt-4 space-y-2 text-sm text-slate-600">
            <li className="flex gap-2"><Icon name="timer" size={18} /> Raspundem de obicei in 24 de ore.</li>
            <li className="flex gap-2"><Icon name="shield" size={18} /> Nu cerem niciodata parola sau datele cardului.</li>
            <li className="flex gap-2"><Icon name="book" size={18} /> Multe raspunsuri sunt deja la Intrebari frecvente.</li>
          </ul>
        </div>

        {state === 'sent' ? (
          <div className="grid place-items-center rounded-2xl bg-emerald-50 p-6 text-center ring-1 ring-emerald-200">
            <div>
              <p className="text-3xl">✓</p>
              <p className="mt-2 font-semibold text-emerald-900">Mesajul a ajuns la administrator.</p>
              <p className="mt-1 text-sm text-emerald-800">{user ? 'Iti raspundem in Chat si prin notificare.' : `Iti raspundem la ${email}.`}</p>
              <button onClick={() => (setMessage(''), setState('idle'))} className="mt-4 text-sm font-semibold text-emerald-800 underline">
                Trimite alt mesaj
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-3">
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">Despre ce e vorba?</p>
              <div className="flex flex-wrap gap-1.5">
                {TOPICS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTopic(t)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${topic === t ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 ring-slate-300 hover:ring-indigo-300'}`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">Mesajul tau</span>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                maxLength={1800}
                placeholder="Ex: Am platit comanda #4821 acum 3 zile si vanzatorul nu a expediat inca..."
                className="w-full rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </label>
            {!user && (
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">Emailul tau (ca sa-ti raspundem)</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nume@exemplu.ro"
                  className="w-full rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </label>
            )}
            {error && <p className="text-sm font-medium text-rose-700">{error}</p>}
            <button
              disabled={state === 'sending'}
              className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-md disabled:opacity-60 sm:w-auto"
            >
              {state === 'sending' ? 'Se trimite...' : 'Trimite mesajul'}
            </button>
          </form>
        )}
      </div>
    </section>
  )
}

export default function HelpSection() {
  const [feedback, setFeedback] = useState(false)
  const card = 'flex flex-col rounded-3xl bg-white/85 p-6 ring-1 ring-slate-200/80 backdrop-blur'
  return (
    <section id="ajutor" className="scroll-mt-24">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">Contact si ajutor</h1>
      <p className="mt-1 text-sm text-slate-500">Scrie-ne, spune-ne parerea ta sau cauta raspunsul la intrebarile frecvente</p>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <ContactCard />
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-1 lg:grid-cols-1">
          <div id="feedback" className={card}>
            <Icon name="sparkles" size={34} />
            <h3 className="mt-2 font-semibold text-slate-900">Feedback</h3>
            <p className="mt-1 flex-1 text-sm text-slate-600">Ceva nu merge, ai o idee sau iti place ceva? Ne ajuta sa facem site-ul mai bun.</p>
            <button
              type="button"
              onClick={() => setFeedback(true)}
              className="mt-4 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:ring-indigo-400"
            >
              Trimite feedback
            </button>
          </div>
          <div className={card}>
            <Icon name="book" size={34} />
            <h3 className="mt-2 font-semibold text-slate-900">Intrebari frecvente</h3>
            <p className="mt-1 flex-1 text-sm text-slate-600">Cum licitezi, cum platesti, livrarea, protectia cumparatorului si contul tau.</p>
            <Link
              to="/intrebari"
              className="mt-4 rounded-xl bg-white px-4 py-2.5 text-center text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:ring-indigo-400"
            >
              Vezi intrebarile
            </Link>
          </div>
        </div>
      </div>
      {feedback && createPortal(<FeedbackDialog path="/despre" onClose={() => setFeedback(false)} />, document.body)}
    </section>
  )
}
