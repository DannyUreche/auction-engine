import { useEffect, useState } from 'react'
import { api, formatDate } from '../api.js'
import { passkeysSupported, registerPasskey } from '../passkeys.js'
import { Icon } from './icons.jsx'
import { Alert, Card } from './ui.jsx'

// Account settings: the passkeys of the account; adding one asks the device for the fingerprint/face/PIN
export default function PasskeysCard() {
  const [passkeys, setPasskeys] = useState(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = () =>
    api('/users/me/passkeys')
      .then(setPasskeys)
      .catch(() => setPasskeys([]))
  useEffect(() => {
    load()
  }, [])

  async function add(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await registerPasskey(name.trim() || defaultName())
      setName('')
      setNotice('Gata! Data viitoare poti intra din pagina de login cu „Intra cu passkey”.')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(passkey) {
    if (!window.confirm(`Stergi passkey-ul "${passkey.name}"?`)) return
    await api(`/users/me/passkeys/${passkey.id}`, { method: 'DELETE' })
    await load()
  }

  return (
    <Card>
      <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <Icon name="fingerprint" size={24} /> Passkeys
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        Intri cu amprenta, fata sau PIN-ul telefonului ori laptopului, fara parola si fara cod. Cheia secreta ramane pe dispozitiv; noi pastram doar
        cheia publica.
      </p>

      {passkeys?.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
          {passkeys.map((passkey) => (
            <li key={passkey.id} className="flex items-center gap-3 px-4 py-3">
              <Icon name="fingerprint" size={20} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{passkey.name}</p>
                <p className="text-xs text-slate-500">
                  adaugat {formatDate(passkey.createdAt)}
                  {passkey.lastUsedAt ? ` · folosit ${formatDate(passkey.lastUsedAt)}` : ' · nefolosit inca'}
                </p>
              </div>
              <button type="button" onClick={() => remove(passkey)} className="text-sm font-semibold text-rose-600 hover:text-rose-500">
                Sterge
              </button>
            </li>
          ))}
        </ul>
      )}

      {passkeysSupported() ? (
        <form onSubmit={add} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder={`Nume (ex: ${defaultName()})`}
            className="flex-1 rounded-xl border-0 bg-white px-3 py-2.5 text-sm shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-violet-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md transition hover:brightness-110 disabled:opacity-50"
          >
            <Icon name="fingerprint" size={16} mono /> {busy ? 'Asteptam dispozitivul...' : 'Adauga passkey'}
          </button>
        </form>
      ) : (
        <p className="mt-4 text-sm text-slate-500">Browserul acesta nu suporta passkeys.</p>
      )}
      {notice && <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200">{notice}</p>}
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </Card>
  )
}

// A guess of the device for the default name
function defaultName() {
  const agent = navigator.userAgent
  if (/iPhone|iPad/.test(agent)) return 'iPhone'
  if (/Android/.test(agent)) return 'Telefon Android'
  if (/Mac/.test(agent)) return 'Mac'
  if (/Windows/.test(agent)) return 'Windows'
  return 'Dispozitivul meu'
}
