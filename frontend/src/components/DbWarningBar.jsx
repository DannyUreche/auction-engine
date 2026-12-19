import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api } from '../api.js'
import { Icon } from './icons.jsx'

// Admins only: a bar under the header when the free database nears one of its limits (monthly transfer, compute
// hours, space) or the economy mode is on. The server answers from memory (GET /api/admin/db/level); it is asked when
// the admin opens a page, at most every 5 minutes, never in the background. Hiding it lasts for this browser session
// and this level: a worse level (or the economy mode starting) shows again.
const EVERY_MS = 5 * 60 * 1000
let askedAt = 0
let known = null

// The economy mode was switched: ask again on the next page
export function refreshDbLevel() {
  askedAt = 0
}

export const DB_LEVELS = {
  WATCH: { label: 'Atentie', tone: 'bg-amber-50 text-amber-900 ring-amber-200' },
  WARNING: { label: 'Avertizare', tone: 'bg-orange-50 text-orange-900 ring-orange-200' },
  CRITICAL: { label: 'Critic', tone: 'bg-red-50 text-red-900 ring-red-200' },
}

export default function DbWarningBar() {
  const { pathname, search } = useLocation()
  const [level, setLevel] = useState(known)
  const [hidden, setHidden] = useState(() => sessionStorage.getItem('dbWarningHidden'))

  useEffect(() => {
    if (Date.now() - askedAt < EVERY_MS) return
    askedAt = Date.now()
    api('/admin/db/level')
      .then((value) => {
        known = value
        setLevel(value)
      })
      .catch(() => {})
  }, [pathname])

  const economy = level?.economy === true
  const look = level && (DB_LEVELS[level.level] ?? (economy ? DB_LEVELS.WATCH : null))
  const key = level && (economy ? `${level.level}:economy` : level.level)
  // the admin page's "Baza de date" tab shows all of it
  if (!look || hidden === key || (pathname === '/admin' && search.includes('tab=db'))) return null

  function hide() {
    sessionStorage.setItem('dbWarningHidden', key)
    setHidden(key)
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6">
      <div role="status" className={`flex items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-sm ring-1 ${look.tone}`}>
        <Icon name="database" size={20} mono />
        <p className="min-w-0 flex-1">
          <b>Baza de date · {economy ? 'Mod economic' : look.label}:</b>{' '}
          {economy
            ? 'cautarile si listele grele sunt limitate pentru vizitatori, ca baza sa nu ramana fara transfer.'
            : (level.warnings[0] ?? 'consumul lunii a trecut de jumatatea limitei.')}{' '}
          <Link to="/admin?tab=db" className="font-semibold underline underline-offset-2">
            Vezi detalii
          </Link>
        </p>
        <button type="button" onClick={hide} aria-label="Ascunde avertizarea" className="shrink-0 rounded px-1 font-semibold opacity-70 hover:opacity-100">
          ✕
        </button>
      </div>
    </div>
  )
}
