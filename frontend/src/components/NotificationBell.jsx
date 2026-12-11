import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api, timeAgo } from '../api.js'
import { useAuth } from '../auth.jsx'
import { useAuctionEvents } from '../events.jsx'
import { Icon } from './icons.jsx'
import PushToggle from './PushToggle.jsx'
import { useT } from '../i18n.jsx'

const ICONS = { OUTBID: 'trendDown', NEW_BID: 'coins', WON: 'trophy', SOLD: 'tagCheck', UNSOLD: 'hourglass', MESSAGE: 'chat', STARTED: 'timer', QUESTION: 'chat', ANSWER: 'chat', ALERT: 'sparkles', OFFER: 'coins', OFFER_REPLY: 'coins', NEW_LISTING: 'bell', LIVE_SHOW: 'gavel', ORDER_SHIPPED: 'cart', ORDER_COMPLETED: 'coins', ORDER_DISPUTE: 'flag', ORDER_RESOLVED: 'shield', MODERATION: 'flag', DEAL: 'tag', WATCH_ENDED: 'heart' }

// Clopotelul din bara de sus: notificarile utilizatorului logat, cu numarul celor necitite.
// Lista se reincarca instant cand serverul anunta o notificare noua pentru acest utilizator.
export default function NotificationBell() {
  const t = useT()
  const { user } = useAuth()
  const [data, setData] = useState({ unread: 0, items: [] })
  const [open, setOpen] = useState(false)
  const [ring, setRing] = useState(0)
  const boxRef = useRef(null)

  const load = useCallback(() => {
    api('/notifications')
      .then(setData)
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (user) load()
  }, [user, load])

  useAuctionEvents((event) => {
    if (event.type === 'notification' && event.username === user?.username) {
      load()
      setRing((n) => n + 1) // clopotelul "suna" (animatie)
    }
  })

  // Click in afara panoului il inchide
  useEffect(() => {
    if (!open) return
    const close = (event) => {
      if (!boxRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  function toggle() {
    const next = !open
    setOpen(next)
    // La deschidere, notificarile devin citite (iar cele noi raman evidentiate cat timp panoul e deschis)
    if (next && data.unread > 0) {
      api('/notifications/read-all', { method: 'POST' })
        .then((fresh) => setData({ ...fresh, items: data.items }))
        .catch(() => {})
    }
  }

  if (!user) return null
  const now = Date.now()

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={data.unread ? `${data.unread > 9 ? '9+' : data.unread} notificari necitite` : 'Notificari'}
        className="relative grid h-9 w-9 place-items-center rounded-full bg-white/80 text-slate-600 ring-1 ring-slate-200 transition hover:text-indigo-600 hover:ring-indigo-300"
      >
        <span key={ring} className={`grid place-items-center ${ring ? 'animate-bell' : ''}`}>
          <Icon name="bell" size={20} />
        </span>
        {data.unread > 0 && (
          <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 px-1 text-[10px] font-bold text-white shadow-md">
            {data.unread > 9 ? '9+' : data.unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] origin-top-right max-sm:fixed max-sm:inset-x-2 max-sm:top-16 max-sm:w-auto max-sm:max-w-none animate-fade-up overflow-hidden rounded-2xl bg-white/95 shadow-2xl ring-1 ring-slate-200 backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="font-semibold text-slate-900">{t('Notificari')}</p>
            <span className="text-xs text-slate-400">{t('ultimele 30')}</span>
          </div>
          {data.items.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">{t('Nicio notificare inca.')}</p>
          ) : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {data.items.map((n) => (
                <li key={n.id}>
                  <Link
                    to={n.itemId ? `/items/${n.itemId}` : '/account'}
                    onClick={() => setOpen(false)}
                    className={`flex gap-3 px-4 py-3 transition hover:bg-slate-50 ${n.read ? '' : 'bg-indigo-50/60'}`}
                  >
                    <Icon name={ICONS[n.type] ?? 'bell'} size={22} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-slate-700">{n.message}</span>
                      <span className="mt-0.5 block text-xs text-slate-400">{timeAgo(n.createdAt, now)}</span>
                    </span>
                    {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <PushToggle />
        </div>
      )}
    </div>
  )
}

// The same list inside the phone Profil menu, for phones too narrow for the bell (PhoneShortcuts moves it there).
// Loads when it opens and marks everything read, like opening the bell.
export function NotificationsInline({ onPick }) {
  const t = useT()
  const [items, setItems] = useState(null)
  useEffect(() => {
    api('/notifications')
      .then((data) => {
        setItems(data.items)
        if (data.unread > 0) api('/notifications/read-all', { method: 'POST' }).catch(() => {})
      })
      .catch(() => setItems([]))
  }, [])
  if (!items) return <p className="px-4 py-3 text-sm text-slate-500">{t('Se incarca...')}</p>
  if (items.length === 0) return <p className="px-4 py-3 text-sm text-slate-500">{t('Nicio notificare inca.')}</p>
  const now = Date.now()
  return (
    <ul className="divide-y divide-slate-100 bg-slate-50/60">
      {items.slice(0, 10).map((n) => (
        <li key={n.id}>
          <Link to={n.itemId ? `/items/${n.itemId}` : '/account'} onClick={onPick} className={`flex gap-3 px-4 py-2.5 ${n.read ? '' : 'bg-indigo-50/70'}`}>
            <Icon name={ICONS[n.type] ?? 'bell'} size={18} className="mt-0.5" />
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-slate-700">{n.message}</span>
              <span className="block text-[11px] text-slate-400">{timeAgo(n.createdAt, now)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
