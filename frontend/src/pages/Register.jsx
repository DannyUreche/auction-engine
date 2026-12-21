import { useState } from 'react'
import { Link, Navigate } from 'react-router'
import { useAuth } from '../auth.jsx'
import AuthShell from '../components/AuthShell.jsx'
import GoogleButton from '../components/GoogleButton.jsx'
import { Alert, Button, Field, Input } from '../components/ui.jsx'
import { useLanguage, useT } from '../i18n.jsx'
import { detectCountry, MARKETS, marketOf } from '../markets.js'
import { EmailConfirm, TwoFactorStep } from './Login.jsx'

export default function Register() {
  const t = useT()
  const { user, register, confirmEmail, loginTwoFactor } = useAuth()
  const { lang } = useLanguage()
  // The country gives the home currency (converter) and suggests the language; both can be changed later in the settings
  const [form, setForm] = useState(() => ({ username: '', email: '', password: '', country: detectCountry(), language: lang }))
  const [error, setError] = useState('')
  // the address the confirmation code went to; the account works once the code is typed
  const [pending, setPending] = useState('')
  const [ticket, setTicket] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  // Dupa inregistrare utilizatorul este logat automat si ajunge pe pagina principala
  if (user) return <Navigate to="/" replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const result = await register(form.username, form.email, form.password, { country: form.country, language: form.language })
      if (result?.verificationRequired) {
        setPending(result.email || form.email)
        setSubmitting(false)
      }
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
    }
  }

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value })

  if (ticket) {
    return (
      <AuthShell title={t('Verificare in doi pasi')} subtitle={t('Deschide aplicatia de autentificare si scrie codul de 6 cifre')}>
        <TwoFactorStep onSubmit={(code) => loginTwoFactor(ticket, code)} onBack={() => setTicket(null)} />
      </AuthShell>
    )
  }

  if (pending) {
    return (
      <AuthShell title={t('Confirma adresa de email')} subtitle={t('Ultimul pas: scrie codul primit pe email')}>
        <EmailConfirm
          email={pending}
          onCode={async (code) => {
            const result = await confirmEmail(pending, code, { username: form.username, password: form.password })
            if (result.twoFactorTicket) setTicket(result.twoFactorTicket)
          }}
          onBack={() => setPending('')}
        />
      </AuthShell>
    )
  }

  return (
    <AuthShell title={t('Creeaza un cont')} subtitle={t('Dureaza mai putin de un minut')}>
      <form onSubmit={handleSubmit} className="space-y-5">
        <Alert>{error}</Alert>
        <Field label="Username" hint={t('Intre 3 si 50 de caractere: litere, cifre, punct, minus si underscore')}>
          <Input
            value={form.username}
            onChange={update('username')}
            autoComplete="username"
            autoFocus
            required
            minLength={3}
            maxLength={50}
            pattern="[A-Za-z0-9._\-]+"
            title={t('Litere, cifre, punct, minus si underscore')}
          />
        </Field>
        <Field label="Email">
          <Input type="email" value={form.email} onChange={update('email')} autoComplete="email" required />
        </Field>
        <Field label={t('Parola')} hint={t('Minim 6 caractere')}>
          <Input
            type="password"
            value={form.password}
            onChange={update('password')}
            autoComplete="new-password"
            minLength={6}
            maxLength={72}
            required
          />
        </Field>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label={t('Tara')} hint={`${t('Moneda')}: ${marketOf(form.country).currency}`}>
            <select
              value={form.country}
              onChange={(event) => setForm({ ...form, country: event.target.value, language: marketOf(event.target.value).language })}
              className="block w-full rounded-xl border-0 bg-white px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            >
              {MARKETS.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Limba')}>
            <select
              value={form.language}
              onChange={update('language')}
              className="block w-full rounded-xl border-0 bg-white px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            >
              <option value="ro">Romana</option>
              <option value="en">English</option>
            </select>
          </Field>
        </div>
        <Button type="submit" loading={submitting} className="w-full">
          {t('Creeaza contul')}
        </Button>
      </form>
      <GoogleButton />
      <p className="mt-6 text-center text-sm text-slate-500">
        {t('Ai deja cont?')}{' '}
        <Link to="/login" className="font-semibold text-indigo-600 hover:text-indigo-500">
          {t('Intra in cont')}
        </Link>
      </p>
    </AuthShell>
  )
}
