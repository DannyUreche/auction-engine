import { useState } from 'react'
import { useAuth } from '../auth.jsx'
import { useT } from '../i18n.jsx'
import { passkeysSupported } from '../passkeys.js'
import { Icon } from './icons.jsx'

// "Intra cu passkey" on the login page: no username or password, the device asks for the fingerprint/face/PIN
export default function PasskeyButton() {
  const { loginWithPasskey } = useAuth()
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!passkeysSupported()) return null

  async function click() {
    setBusy(true)
    setError('')
    try {
      await loginWithPasskey()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={click}
        disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-slate-300 transition hover:ring-violet-400 disabled:opacity-60"
      >
        <Icon name="fingerprint" size={20} />
        {busy ? t('Asteptam dispozitivul...') : t('Intra cu passkey')}
      </button>
      {error && <p className="mt-2 text-center text-sm text-rose-600">{error}</p>}
    </div>
  )
}
