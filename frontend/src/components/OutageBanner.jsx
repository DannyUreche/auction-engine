import { useEffect, useState } from 'react'
import { api, apiUnavailable } from '../api.js'
import { pollWhileVisible } from '../pollVisible.js'
import { Icon } from './icons.jsx'

// A bar under the header when the server answers 503 because its database doesn't answer (the free database is stopped
// until next month once its monthly allowance is used up; the site keeps running without it). While it shows, the tab
// asks /api/health every 30 s (only while someone looks at it) and offers a reload once the database answers again.
const CHECK_MS = 30 * 1000

export default function OutageBanner() {
  const [state, setState] = useState(() => (apiUnavailable() ? 'down' : null))

  useEffect(() => {
    const down = () => setState((current) => current ?? 'down')
    window.addEventListener('api:unavailable', down)
    return () => window.removeEventListener('api:unavailable', down)
  }, [])

  useEffect(() => {
    if (state !== 'down') return undefined
    return pollWhileVisible(() => {
      api('/health', { auth: false })
        .then((health) => health?.database && setState('back'))
        .catch(() => {})
    }, CHECK_MS)
  }, [state])

  if (!state) return null
  const back = state === 'back'

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6">
      <div
        role="status"
        className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-4 py-3 text-sm shadow-sm ring-1 ${back ? 'bg-emerald-50 text-emerald-900 ring-emerald-200' : 'bg-amber-50 text-amber-900 ring-amber-200'}`}
      >
        <Icon name="database" size={20} mono />
        {back ? (
          <>
            <p className="min-w-0 flex-1 font-semibold">Baza de date merge din nou.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-white px-3 py-1.5 font-semibold text-emerald-900 shadow-sm ring-1 ring-emerald-300 hover:bg-emerald-100"
            >
              Reincarca pagina
            </button>
          </>
        ) : (
          <p className="min-w-0 flex-1">
            <b>Baza de date nu raspunde momentan.</b> Licitatiile nu se pot incarca acum; pagina verifica singura si te anunta cand merg din nou.
          </p>
        )}
      </div>
    </div>
  )
}
