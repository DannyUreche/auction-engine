import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { useAuth } from '../auth.jsx'
import { api } from '../api.js'
import AuthShell from '../components/AuthShell.jsx'
import GoogleButton from '../components/GoogleButton.jsx'
import PasskeyButton from '../components/PasskeyButton.jsx'
import { Icon } from '../components/icons.jsx'
import { Alert, Button, Field, Input } from '../components/ui.jsx'
import { useT } from '../i18n.jsx'

export default function Login() {
  const t = useT()
  const { user, login, loginTwoFactor, loginWithEmailCode, confirmEmail } = useAuth()
  const location = useLocation()
  // a Google sign-in started on another page (Register) arrives here when the account has 2FA
  const [ticket, setTicket] = useState(location.state?.twoFactorTicket ?? null)
  // "password" or "email" (a 6-digit code sent to the account's address; offered only when the server sends emails)
  const [mode, setMode] = useState('password')
  const [emailCodes, setEmailCodes] = useState(false)
  const [codeEmail, setCodeEmail] = useState('')
  // the password was right but the account's address is not confirmed yet: the code we just emailed to it
  const [confirmAddress, setConfirmAddress] = useState('')

  useEffect(() => {
    api('/auth/email-code/config', { auth: false })
      .then((config) => setEmailCodes(config.enabled))
      .catch(() => setEmailCodes(false))
  }, [])
  const [form, setForm] = useState({ username: '', password: '' })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Dupa login (sau daca e deja logat) il trimitem pe pagina pe care voia sa o vada
  if (user) return <Navigate to={location.state?.from || '/'} replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const result = await login(form.username, form.password)
      if (result.confirmEmail) {
        setConfirmAddress(result.confirmEmail)
        setSubmitting(false)
      } else if (result.twoFactorTicket) {
        setTicket(result.twoFactorTicket)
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
        <TwoFactorStep
          onSubmit={(code) => loginTwoFactor(ticket, code)}
          onBack={() => {
            setTicket(null)
            setForm({ ...form, password: '' })
          }}
        />
      </AuthShell>
    )
  }

  if (confirmAddress) {
    return (
      <AuthShell title={t('Confirma adresa de email')} subtitle={t('Contul tau nu e confirmat inca')}>
        <EmailConfirm
          email={confirmAddress}
          onCode={async (code) => {
            const result = await confirmEmail(confirmAddress, code, { username: form.username, password: form.password })
            if (result.twoFactorTicket) setTicket(result.twoFactorTicket)
          }}
          onBack={() => {
            setConfirmAddress('')
            setForm({ ...form, password: '' })
          }}
        />
      </AuthShell>
    )
  }

  if (mode === 'email') {
    return (
      <AuthShell
        title={t('Intra cu un cod pe email')}
        subtitle={codeEmail ? t('Scrie codul de 6 cifre primit pe email') : t('Iti trimitem un cod de 6 cifre pe adresa contului')}
      >
        <EmailCodeLogin
          email={codeEmail}
          onSent={setCodeEmail}
          onCode={async (code) => {
            const result = await loginWithEmailCode(codeEmail, code)
            if (result.twoFactorTicket) setTicket(result.twoFactorTicket)
          }}
          onBack={() => {
            setMode('password')
            setCodeEmail('')
          }}
        />
      </AuthShell>
    )
  }

  return (
    <AuthShell title={t('Bine ai revenit')} subtitle={t('Intra in cont ca sa licitezi si sa vinzi obiecte')}>
      <form onSubmit={handleSubmit} className="space-y-5">
        <Alert>{error}</Alert>
        <Field label={t('Username sau email')}>
          <Input value={form.username} onChange={update('username')} autoComplete="username" autoFocus required />
        </Field>
        <Field label={t('Parola')}>
          <Input
            type="password"
            value={form.password}
            onChange={update('password')}
            autoComplete="current-password"
            required
          />
        </Field>
        <div className="-mt-2 text-right">
          <Link to="/forgot-password" className="text-sm font-medium text-indigo-600 hover:text-indigo-500">
            {t('Ai uitat parola?')}
          </Link>
        </div>
        <Button type="submit" loading={submitting} className="w-full">
          {t('Intra in cont')}
        </Button>
      </form>
      {error.includes('a fost blocat') && <BlockedAppeal username={form.username} password={form.password} />}
      {emailCodes && (
        <button
          type="button"
          onClick={() => setMode('email')}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-slate-300 transition hover:ring-indigo-400"
        >
          <Icon name="mail" size={20} />
          {t('Intra cu un cod pe email')}
        </button>
      )}
      <PasskeyButton />
      <GoogleButton onTwoFactor={setTicket} />
      <p className="mt-6 text-center text-sm text-slate-500">
        {t('Nu ai cont?')}{' '}
        <Link to="/register" className="font-semibold text-indigo-600 hover:text-indigo-500">
          {t('Creeaza unul')}
        </Link>
      </p>
    </AuthShell>
  )
}

// Login without a password: the address first, then the 6-digit code from the email (same boxes as the 2FA step)
function EmailCodeLogin({ email, onSent, onCode, onBack }) {
  const t = useT()
  const [address, setAddress] = useState(email)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function send(event) {
    event?.preventDefault()
    setError('')
    setBusy(true)
    try {
      const result = await api('/auth/email-code', { method: 'POST', body: { email: address.trim() }, auth: false })
      setNotice(result.mesaj)
      onSent(address.trim())
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (!email) {
    return (
      <form onSubmit={send} className="space-y-5">
        <Alert>{error}</Alert>
        <Field label={t('Emailul contului')}>
          <Input type="email" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="email" autoFocus required />
        </Field>
        <Button type="submit" loading={busy} className="w-full">
          {t('Trimite codul')}
        </Button>
        <button type="button" onClick={onBack} className="w-full text-sm font-semibold text-indigo-600 hover:text-indigo-500">
          {t('Intra cu parola')}
        </button>
      </form>
    )
  }
  return (
    <div className="space-y-4">
      {notice && <Alert tone="success">{notice}</Alert>}
      <TwoFactorStep icon="mail" backupCodes={false} onSubmit={onCode} onBack={() => onSent('')} />
      <p className="text-center text-sm text-slate-600">
        {t('Nu ai primit codul? Verifica si folderul Spam sau')}{' '}
        <button type="button" onClick={() => send()} disabled={busy} className="font-semibold text-indigo-600 hover:text-indigo-500">
          {t('cere unul nou')}
        </button>
      </p>
    </div>
  )
}

// A blocked account can't log in, so it appeals here with the same username and password (DSA art. 20)
function BlockedAppeal({ username, password }) {
  const [text, setText] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function send(e) {
    e.preventDefault()
    setError('')
    try {
      await api('/auth/appeal', { method: 'POST', auth: false, body: { username, password, text } })
      setSent(true)
    } catch (err) {
      setError(err.message)
    }
  }

  if (sent) {
    return (
      <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
        Contestatia a fost trimisa. Un administrator o analizeaza si primesti raspunsul pe email.
      </p>
    )
  }
  return (
    <form onSubmit={send} className="mt-4 space-y-2 rounded-2xl bg-white/80 p-4 ring-1 ring-slate-200">
      <p className="text-sm font-semibold text-slate-900">Contesta blocarea contului</p>
      <p className="text-xs text-slate-500">Motivul blocarii ti-a fost trimis pe email. Spune de ce crezi ca decizia e gresita.</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={2000}
        aria-label="Motivul contestatiei"
        className="block w-full rounded-xl border-0 bg-white px-3 py-2 text-sm shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
      />
      {error && <p className="text-sm text-rose-700">{error}</p>}
      <button
        type="submit"
        disabled={text.trim().length < 20}
        className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
      >
        Trimite contestatia
      </button>
    </form>
  )
}

// The code from the confirmation email (new accounts, and the login of an account not confirmed yet): the same digit
// boxes as the two-factor step, with "send a new code" (at most one a minute here, three an hour on the server)
export function EmailConfirm({ email, onCode, onBack }) {
  const t = useT()
  const [notice, setNotice] = useState('')
  const [wait, setWait] = useState(60)

  useEffect(() => {
    if (wait <= 0) return undefined
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  async function resend() {
    setWait(60)
    const data = await api('/auth/resend-verification', { method: 'POST', body: { email }, auth: false }).catch((err) => ({ mesaj: err.message }))
    setNotice(data.mesaj)
  }

  return (
    <div className="space-y-4">
      <p className="text-center text-sm text-slate-600">
        {t('Ti-am trimis un cod de 6 cifre pe')} <span className="font-semibold break-all text-slate-900">{email}</span>
      </p>
      {notice && <Alert tone="success">{notice}</Alert>}
      <TwoFactorStep icon="mail" backupCodes={false} onSubmit={onCode} onBack={onBack} />
      <p className="text-center text-sm text-slate-600">
        {t('Nu ai primit codul? Verifica si folderul Spam sau')}{' '}
        {wait > 0 ? (
          <span className="font-semibold text-slate-500">{t('cere unul nou in')} {wait} s</span>
        ) : (
          <button type="button" onClick={resend} className="font-semibold text-indigo-600 hover:text-indigo-500">
            {t('cere unul nou')}
          </button>
        )}
      </p>
    </div>
  )
}

// Second login step: six separate digit boxes (paste works too); "use a backup code" switches to a text field
export function TwoFactorStep({ onSubmit, onBack, icon = 'shield', backupCodes = true }) {
  const t = useT()
  const [digits, setDigits] = useState(['', '', '', '', '', ''])
  const [backup, setBackup] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const boxes = useRef([])

  async function submit(code) {
    setBusy(true)
    setError('')
    try {
      await onSubmit(code)
    } catch (err) {
      setError(err.message)
      setDigits(['', '', '', '', '', ''])
      boxes.current[0]?.focus()
      setBusy(false)
    }
  }

  function type(index, value) {
    const clean = value.replace(/\D/g, '')
    if (clean.length > 1) {
      // Pasted the whole code
      const next = clean.slice(0, 6).split('')
      while (next.length < 6) next.push('')
      setDigits(next)
      if (clean.length >= 6) submit(clean.slice(0, 6))
      return
    }
    const next = [...digits]
    next[index] = clean
    setDigits(next)
    if (clean && index < 5) boxes.current[index + 1]?.focus()
    if (next.every(Boolean)) submit(next.join(''))
  }

  if (backup !== null) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit(backup)
        }}
        className="space-y-4"
      >
        <Alert>{error}</Alert>
        <Field label={t('Cod de rezerva')}>
          <Input value={backup} onChange={(e) => setBackup(e.target.value)} placeholder="abcde-fghjk" autoFocus required />
        </Field>
        <Button type="submit" loading={busy} className="w-full">
          {t('Intra in cont')}
        </Button>
        <button type="button" onClick={() => setBackup(null)} className="w-full text-sm font-semibold text-indigo-600 hover:text-indigo-500">
          {t('Foloseste codul din aplicatie')}
        </button>
      </form>
    )
  }

  return (
    <div className="space-y-5">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/30">
        <Icon name={icon} size={34} mono className="text-white" />
      </div>
      <Alert>{error}</Alert>
      <div className="flex justify-center gap-2">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              boxes.current[index] = el
            }}
            value={digit}
            onChange={(e) => type(index, e.target.value)}
            onKeyDown={(e) => e.key === 'Backspace' && !digit && index > 0 && boxes.current[index - 1]?.focus()}
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            autoFocus={index === 0}
            disabled={busy}
            aria-label={`${t('Cifra')} ${index + 1}`}
            className={`h-14 w-12 rounded-xl border-0 bg-white text-center text-2xl font-bold text-slate-900 shadow-sm ring-1 transition ring-inset focus:ring-2 focus:ring-indigo-600 focus:outline-none ${
              digit ? 'ring-indigo-400' : 'ring-slate-300'
            } ${index === 2 ? 'mr-3' : ''}`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onBack} className="font-medium text-slate-500 hover:text-slate-700">
          ← {t('Inapoi')}
        </button>
        {backupCodes && (
          <button type="button" onClick={() => setBackup('')} className="font-semibold text-indigo-600 hover:text-indigo-500">
            {t('Foloseste un cod de rezerva')}
          </button>
        )}
      </div>
    </div>
  )
}
