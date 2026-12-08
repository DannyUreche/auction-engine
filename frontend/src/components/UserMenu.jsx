import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useT } from '../i18n.jsx'
import { Icon } from './icons.jsx'

// The avatar in the header opens the account menu: on hover with a mouse (laptops), on a tap on touch screens and
// with Enter/Space from the keyboard. Escape, a click outside or a navigation closes it. "Iesire" is the last entry.
export default function UserMenu({ user, onLogout }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const holder = useRef(null)
  const closeTimer = useRef(0)
  const { pathname, search } = useLocation()

  useEffect(() => setOpen(false), [pathname, search])
  useEffect(() => {
    if (!open) return
    const outside = (event) => holder.current && !holder.current.contains(event.target) && setOpen(false)
    const escape = (event) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  // Mouse only: touch screens also fire pointer events, but there the tap decides
  const hoverOpen = (event) => {
    if (event.pointerType !== 'mouse') return
    clearTimeout(closeTimer.current)
    setOpen(true)
  }
  const hoverClose = (event) => {
    if (event.pointerType !== 'mouse') return
    closeTimer.current = setTimeout(() => setOpen(false), 180)
  }

  const items = [
    { to: '/', icon: 'gavel', label: t('Licitatii active') },
    { to: '/account', icon: 'house', label: t('Profilul si contul meu') },
    { to: '/account?tab=items', icon: 'tag', label: t('Obiectele mele') },
    { to: '/account?tab=bids', icon: 'gavel', label: t('Ofertele mele') },
    { to: '/account?tab=orders', icon: 'box', label: t('Comenzi') },
    { to: '/account?tab=wallet', icon: 'wallet', label: t('Portofel') },
    { to: '/account?tab=watched', icon: 'heart', label: t('Urmarite') },
    { to: '/account?tab=collections', icon: 'bookmark', label: t('Colectii') },
    { to: '/account?tab=alerts', icon: 'search', label: t('Cautari salvate') },
    { to: '/pentru-tine', icon: 'sparkles', label: t('Pentru tine') },
    { to: '/account?tab=settings', icon: 'shield', label: t('Setari cont') },
    ...(user.admin ? [{ to: '/admin', icon: 'server', label: 'Admin' }] : []),
  ]

  return (
    <div ref={holder} className="relative" onPointerEnter={hoverOpen} onPointerLeave={hoverClose}>
      <button
        type="button"
        onClick={(event) => (event.nativeEvent.pointerType === 'mouse' ? setOpen(true) : setOpen((value) => !value))}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${user.username}: ${t('meniul contului')}`}
        className="flex items-center gap-2 rounded-full bg-white/80 p-1 text-sm ring-1 ring-slate-200 transition hover:ring-indigo-300 2xl:pr-3"
      >
        <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-xs font-bold text-white">
          {user.username[0]?.toUpperCase()}
        </span>
        <span className="hidden max-w-32 truncate font-semibold text-slate-800 2xl:inline">{user.username}</span>
        <span aria-hidden="true" className={`hidden text-xs text-slate-500 transition 2xl:inline ${open ? 'rotate-180' : ''}`}>
          ▾
        </span>
      </button>

      {open && (
        // pt-2 instead of a margin: the pointer crosses no gap between the avatar and the menu
        <div className="absolute top-full right-0 z-40 w-64 max-w-[calc(100vw-1.5rem)] pt-2">
          <div role="menu" aria-label={t('Meniul contului')} className="animate-fade-up overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
            <div className="border-b border-slate-100 px-4 py-3">
              <p className="truncate text-sm font-bold text-slate-900">{user.username}</p>
              {user.email && <p className="truncate text-xs text-slate-500">{user.email}</p>}
            </div>
            <div className="max-h-[min(70vh,28rem)] overflow-y-auto py-1">
              {items.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  role="menuitem"
                  className="flex items-center gap-3 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700 focus:bg-indigo-50 focus:outline-none"
                >
                  <Icon name={item.icon} size={18} />
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="border-t border-slate-100 p-1">
              <button
                type="button"
                role="menuitem"
                onClick={onLogout}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold text-rose-700 transition hover:bg-rose-50 focus:bg-rose-50 focus:outline-none"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M12 3v8M6.3 6.6a8 8 0 1 0 11.4 0" />
                </svg>
                {t('Iesire')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
