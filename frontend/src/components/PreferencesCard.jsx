import { useState } from 'react'
import { useAuth } from '../auth.jsx'
import { MARKETS, marketOf } from '../markets.js'
import { Icon } from './icons.jsx'
import { Alert, Button, Card } from './ui.jsx'

const select =
  'block w-full rounded-xl border-0 bg-white px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none'

// "Limba si tara mea" (account settings): the country sets the home currency of the converter and its default bank
export default function PreferencesCard({ user }) {
  const { savePreferences } = useAuth()
  const [country, setCountry] = useState(user.country ?? 'RO')
  const [language, setLanguage] = useState(user.language ?? 'ro')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const changed = country !== user.country || language !== user.language

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    setError('')
    try {
      await savePreferences(country, language)
      setMessage('Salvat. Convertorul valutar foloseste acum moneda ' + marketOf(country).currency + '.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <Icon name="globe" size={22} /> Limba si tara mea
      </h2>
      <p className="mt-1 text-sm text-slate-600">Tara alege moneda ta in convertorul valutar si banca nationala afisata prima.</p>
      <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-700">Tara</span>
          <select value={country} onChange={(event) => setCountry(event.target.value)} className={select}>
            {MARKETS.map((m) => (
              <option key={m.code} value={m.code}>
                {m.name} ({m.currency})
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-700">Limba</span>
          <select value={language} onChange={(event) => setLanguage(event.target.value)} className={select}>
            <option value="ro">Romana</option>
            <option value="en">English</option>
          </select>
        </label>
        <Button type="submit" loading={busy} disabled={!changed}>
          Salveaza
        </Button>
      </form>
      <div className="mt-3 space-y-2">
        {message && <Alert tone="success">{message}</Alert>}
        <Alert>{error}</Alert>
      </div>
    </Card>
  )
}
