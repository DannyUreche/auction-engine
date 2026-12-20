import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink, useLocation } from 'react-router'
import { useAuth } from '../auth.jsx'
import { LanguageToggle, useT } from '../i18n.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import { DealsMark, LiveMark, Podium, useHiddenShortcuts } from './PhoneShortcuts.jsx'
import { NotificationsInline } from './NotificationBell.jsx'
import { FeedbackDialog } from './FeedbackButton.jsx'
import { Icon } from '../components/icons.jsx'

// App-style bottom bar on phones (below 640 px) - Acasa, Cauta, Vinde, Ofertele mele, Profil. "Profil" opens a
// drop-up list like the laptop avatar menu, plus the pages the header's round shortcuts don't cover.

const paths = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm5.2 12.2L21 21',
  plus: 'M12 5v14M5 12h14',
  gavel: 'M13 4l7 7M10 7l7 7M11.5 5.5l-5 5 4 4 5-5M8.5 12.5 3 18l2 2 5.5-5.5M4 21h9',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0',
}

function Glyph({ d }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

// The icon in its 22 px slot; the current page gets a soft pill behind it (owner 2026-12-20: the bar was hard to read).
// The pill is absolute, so the slot and the labels stay where they were.
function Slot({ active, children }) {
  return (
    <span className="relative grid h-[22px] w-[22px] place-items-center">
      {active && <span aria-hidden="true" className="absolute -inset-x-4 -inset-y-1 rounded-full bg-indigo-100" />}
      <span className="relative grid place-items-center">{children}</span>
    </span>
  )
}

export default function BottomNav() {
  const { user } = useAuth()
  const { pathname, search } = useLocation()
  const [menu, setMenu] = useState(false)
  useEffect(() => setMenu(false), [pathname, search])

  // every tab is 64 px high with its icon in the same 22 px slot, so all labels sit on one line (the big Vinde
  // button rises out of its slot) and the bar is exactly h-16 - the item page's action bar sits on top of it
  const tab = 'relative flex h-16 w-full flex-col items-center justify-center gap-1.5 text-[11px]'
  // slate-700 stays strong in every look (at night it turns light); the current page is bold on its pill
  const tone = (active) => (active ? 'font-bold text-indigo-700' : 'font-medium text-slate-700')
  const links = [
    { to: '/', label: 'Acasa', icon: paths.home, active: pathname === '/' },
    { to: '/cauta', label: 'Cauta', icon: paths.search, active: pathname === '/cauta' },
    { to: '/sell', label: 'Vinde', icon: paths.plus, big: true, active: pathname === '/sell' },
    // the running auctions I bid on, each with Chat and Cumpara (the chat/checkout are still the demo)
    { to: '/ofertele-mele', label: 'Ofertele mele', icon: paths.gavel, active: pathname === '/ofertele-mele' || pathname === '/demo/chat-plata' },
  ]

  return (
    <>
      <nav
        data-bottom-bar
        aria-label="Meniu principal"
        // transform-gpu: its own compositor layer, so phone browsers keep it glued to the bottom while the address
        // bar slides in and out during a scroll (painted with the page, a blurred fixed bar lagged and rose)
        className={`fixed inset-x-0 bottom-0 transform-gpu border-t ${menu ? 'z-[60]' : 'z-40'} border-slate-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl sm:hidden`}
      >
        <ul className="grid grid-cols-5">
          {links.map((link) => (
            <li key={link.label}>
              <NavLink to={link.to} className={`${tab} ${tone(link.active && !menu)}`}>
                {link.big ? (
                  <span className="relative h-[22px] w-12">
                    <span className="absolute bottom-0 left-0 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white shadow-lg shadow-indigo-500/40">
                      <Glyph d={link.icon} />
                    </span>
                  </span>
                ) : (
                  <Slot active={link.active && !menu}>
                    <Glyph d={link.icon} />
                  </Slot>
                )}
                {link.label}
                {link.badge && (
                  <span className="absolute top-1 left-1/2 ml-2 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {link.badge}
                  </span>
                )}
              </NavLink>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setMenu((open) => !open)} aria-expanded={menu} className={`${tab} ${tone(menu || pathname === '/account')}`}>
              <Slot active={menu || pathname === '/account'}>
                {user ? (
                  <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-[11px] font-bold text-white">
                    {user.username[0]?.toUpperCase()}
                  </span>
                ) : (
                  <Glyph d={paths.user} />
                )}
              </Slot>
              {user ? 'Profil' : 'Cont'}
            </button>
          </li>
        </ul>
      </nav>
      {menu && createPortal(<MenuSheet user={user} onClose={() => setMenu(false)} />, document.body)}
    </>
  )
}

// Drop-up list above the Profil tab: the account pages, what did not fit in the header, more pages, "Iesire"
function MenuSheet({ user, onClose }) {
  const t = useT()
  const { logout } = useAuth()
  const hidden = useHiddenShortcuts()
  const [notifications, setNotifications] = useState(false)
  const [feedback, setFeedback] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => {
    const escape = (event) => event.key === 'Escape' && onClose()
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [onClose])

  const items = [
    ...(user
      ? [
          { to: '/account', icon: 'house', label: t('Profilul si contul meu') },
          { to: '/account?tab=settings', icon: 'shield', label: t('Setari cont') },
          { to: '/account?tab=items', icon: 'tag', label: t('Obiectele mele') },
          { to: '/account?tab=bids', icon: 'gavel', label: t('Ofertele mele') },
          { to: '/account?tab=orders', icon: 'box', label: t('Comenzi') },
          { to: '/account?tab=wallet', icon: 'wallet', label: t('Portofel') },
          { to: '/account?tab=collections', icon: 'bookmark', label: t('Colectii') },
          ...(user.admin ? [{ to: '/admin', icon: 'server', label: 'Admin' }] : []),
        ]
      : []),
  ]
  const more = [
    ...(user?.admin ? [{ to: '/piata', icon: 'chart', label: t('Piata in cifre') }] : []),
    { to: '/despre', icon: 'monitor', label: t('Despre') },
    { to: '/ajutor', icon: 'mail', label: t('Contact si ajutor') },
    { to: '/aplicatie', icon: 'download', label: t('Aplicatia') },
  ]
  const row = 'flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-slate-700 active:bg-indigo-50'

  return (
    <div className="fixed inset-0 z-50 sm:hidden">
      <button type="button" aria-label={t('Inchide meniul')} onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div
        role="menu"
        aria-label={t('Meniul contului')}
        className="absolute right-2 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] w-72 max-w-[calc(100vw-1rem)] animate-fade-up overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
      >
        {user ? (
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-bold text-slate-900">{user.username}</p>
            {user.email && <p className="truncate text-xs text-slate-500">{user.email}</p>}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 border-b border-slate-100 p-3">
            <Link to="/login" className="rounded-xl bg-white px-3 py-2.5 text-center text-sm font-semibold text-slate-800 ring-1 ring-slate-300">
              {t('Intra in cont')}
            </Link>
            <Link to="/register" className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-2.5 text-center text-sm font-semibold text-white">
              {t('Creeaza cont')}
            </Link>
          </div>
        )}
        <div className="menu-scroll max-h-[min(60svh,30rem)] overflow-y-auto py-1">
          {items.map((item) => (
            <Link key={item.to} to={item.to} role="menuitem" className={row}>
              <Icon name={item.icon} size={18} />
              {item.label}
            </Link>
          ))}
          {/* the header's round shortcuts that didn't fit on this phone (PhoneShortcuts measures them) */}
          {hidden.length > 0 && (
            <div className="border-t border-slate-100 py-1">
              <p className="px-4 pt-1.5 pb-0.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase">{t('Nu au incaput sus')}</p>
              {hidden.includes('favorites') && (
                <Link to={user ? '/account?tab=watched' : '/login'} role="menuitem" className={row}>
                  <Icon name="heart" size={18} />
                  {t('Anunturi favorite')}
                </Link>
              )}
              {hidden.includes('live') && (
                <Link to="/live" role="menuitem" className={row}>
                  <LiveMark />
                  Live
                </Link>
              )}
              {hidden.includes('deals') && (
                <Link to="/campanii" role="menuitem" className={row}>
                  <DealsMark />
                  {t('Reduceri')}
                </Link>
              )}
              {hidden.includes('bell') && (
                <>
                  <button type="button" role="menuitem" aria-expanded={notifications} onClick={() => setNotifications((open) => !open)} className={row}>
                    <Icon name="bell" size={18} />
                    {t('Notificari')}
                    <span className="ml-auto text-slate-400">{notifications ? '▴' : '▾'}</span>
                  </button>
                  {notifications && <NotificationsInline onPick={onClose} />}
                </>
              )}
              {hidden.includes('leaderboard') && (
                <Link to="/clasament" role="menuitem" className={row}>
                  <Podium size={18} />
                  {t('Clasament')}
                </Link>
              )}
              {(hidden.includes('language') || hidden.includes('theme')) && (
                <div className="flex items-center justify-between gap-3 px-4 py-1.5">
                  <span className="text-sm font-medium text-slate-700">{t('Limba si tema')}</span>
                  <span className="flex items-center gap-2">
                    {hidden.includes('language') && <LanguageToggle />}
                    {hidden.includes('theme') && <ThemeToggle />}
                  </span>
                </div>
              )}
            </div>
          )}
          <div className="my-1 border-t border-slate-100" />
          {more.map((item) => (
            <Link key={item.to} to={item.to} role="menuitem" className={row}>
              <Icon name={item.icon} size={18} />
              {item.label}
            </Link>
          ))}
          {/* on phones the floating Feedback button is hidden; this opens the same dialog in one tap */}
          <button type="button" role="menuitem" onClick={() => setFeedback(true)} className={row}>
            <Icon name="sparkles" size={18} />
            {t('Trimite feedback')}
          </button>
        </div>
        {user && (
          <div className="border-t border-slate-100 p-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => (logout(), window.location.assign('/'))}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-700 active:bg-rose-50"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M12 3v8M6.3 6.6a8 8 0 1 0 11.4 0" />
              </svg>
              {t('Iesire')}
            </button>
          </div>
        )}
      </div>
      {feedback && <FeedbackDialog path={pathname} onClose={() => (setFeedback(false), onClose())} />}
    </div>
  )
}
