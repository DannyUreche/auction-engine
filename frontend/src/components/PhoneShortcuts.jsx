import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink, useLocation } from 'react-router'
import { DealCalendar } from './DealCalendar.jsx'
import { LanguageToggle, useT } from '../i18n.jsx'
import { Icon } from '../components/icons.jsx'
import ThemeToggle from '../components/ThemeToggle.jsx'
import { useAuth } from '../auth.jsx'
import { useWatchlist } from '../watchlist.jsx'
import NotificationBell from './NotificationBell.jsx'
import InstallButton from './InstallButton.jsx'
import { PHONE, useMedia } from '../useMedia.js'

// The phone header's round shortcut buttons next to the logo (the bottom bar has Acasa / Cauta / Vinde / Chat /
// Profil), in the owner's order: favorites, Live, Reduceri (discount calendar), a small gap, RO/EN, day/night,
// Clasament; then the bell and the download button; under 360 px only heart, Live, -%, RO/EN and day/night (owner's choice). Phones differ a lot in width (some are under 300 px), so no fixed breakpoints: the row wraps inside a
// one-line box, whatever doesn't fit falls onto the hidden second line (the last ones first), and the Profil menu
// (BottomNav) offers exactly those through useHiddenShortcuts().

let hiddenNow = []
const listeners = new Set()
function publish(keys) {
  if (keys.join() === hiddenNow.join()) return
  hiddenNow = keys
  listeners.forEach((listener) => listener())
}
const subscribe = (listener) => (listeners.add(listener), () => listeners.delete(listener))
export const useHiddenShortcuts = () => useSyncExternalStore(subscribe, () => hiddenNow)

// Gold, silver and bronze blocks: 2nd place left, 1st in the middle (tallest), 3rd right
export function Podium({ size = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <rect x="1" y="10" width="7.2" height="13" rx="1.5" fill="#94a3b8" />
      <rect x="8.4" y="4" width="7.2" height="19" rx="1.5" fill="#f59e0b" />
      <rect x="15.8" y="13" width="7.2" height="10" rx="1.5" fill="#c2410c" />
      <text x="4.6" y="17.5" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="#fff">2</text>
      <text x="12" y="11.8" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="#fff">1</text>
      <text x="19.4" y="20.4" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="#fff">3</text>
    </svg>
  )
}

const round =
  'relative grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/80 ring-1 ring-slate-200 transition active:scale-95'
const active = ({ isActive }) => `${round} ${isActive ? 'ring-2 ring-indigo-500' : ''}`

export default function PhoneShortcuts() {
  const t = useT()
  const { user } = useAuth()
  const { items } = useWatchlist() ?? {}
  const favorites = user ? items?.length ?? 0 : 0
  const [deals, setDeals] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => setDeals(false), [pathname])

  // Which buttons wrapped onto the hidden second line (offsetTop > 0); re-measured whenever the box changes size.
  // Only on phones (640 px and up the whole row is hidden and the header shows everything), and only from the
  // ResizeObserver: it reports every observed element once right after the browser's own layout, so reading the
  // positions there is free. Measuring synchronously while React was mounting forced the first style and layout
  // pass of the whole page inside React's work (over 2 s on a slow phone).
  const box = useRef(null)
  const phone = useMedia(PHONE)
  useEffect(() => {
    if (!phone) return
    const element = box.current
    const measure = () => {
      // offsetTop counts from the box (it is `relative`; without it, from the header, and everything looked wrapped):
      // the first row starts at 4 (the padding), the hidden second one at 35
      // hidden = on the clipped second line, or switched off for small phones (display: none has no offsetParent)
      publish(
        [...element.querySelectorAll(':scope > [data-key]')]
          .filter((item) => item.dataset.key !== 'gap' && (!item.offsetParent || item.offsetTop > 12))
          .map((item) => item.dataset.key),
      )
    }
    // the box and every button: one that appears later (install, bell) moves the others without resizing the box
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    element.querySelectorAll(':scope > [data-key]').forEach((item) => observer.observe(item))
    return () => {
      observer.disconnect()
      publish([])
    }
  }, [user, phone])

  return (
    <>
      {/* one 28 px row + 4 px padding on every side, overflow-hidden: a wrapped item is clipped away, while the
          rings, the active outline and the favorites count (4 px outside a button) still show in full;
          justify-end keeps the visible ones next to the bell */}
      <div ref={box} className="relative flex h-9 min-w-0 flex-1 flex-wrap items-center justify-end gap-[3px] overflow-hidden p-1 sm:hidden">
        <span data-key="favorites" className="flex shrink-0">
          <NavLink
            to={user ? '/account?tab=watched' : '/login'}
            state={user ? undefined : { from: '/account?tab=watched' }}
            aria-label={t('Anunturi favorite')}
            title={t('Anunturi favorite')}
            className={round}
          >
            <Icon name="heart" size={16} />
            {favorites > 0 && (
              <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 px-0.5 text-[9px] font-bold text-white">
                {favorites > 99 ? '99+' : favorites}
              </span>
            )}
          </NavLink>
        </span>
        <span data-key="live" className="flex shrink-0">
          <NavLink to="/live" aria-label="Live" title="Live" className={active}>
            <LiveMark />
          </NavLink>
        </span>
        <span data-key="deals" className="flex shrink-0">
          <button type="button" onClick={() => setDeals(true)} aria-label={t('Reduceri')} title={t('Reduceri')} className={round}>
            <DealsMark />
          </button>
        </span>
        {/* a small gap between the shopping shortcuts and the settings */}
        <span data-key="gap" aria-hidden="true" className="h-7 w-1.5 shrink-0 max-[359px]:hidden" />
        <span data-key="language" className="flex shrink-0 [&>button]:h-7 [&>button]:px-1.5">
          <LanguageToggle />
        </span>
        <span data-key="theme" className="flex shrink-0 [&>button]:h-7 [&>button]:w-7">
          <ThemeToggle />
        </span>
        {/* small phones (owner, 2026-12-11): heart, Live, -%, RO/EN and day/night stay up; the last three
            (podium, bell, download) go to the Profil menu */}
        <span data-key="leaderboard" className="flex shrink-0 max-[359px]:hidden">
          <NavLink to="/clasament" aria-label={t('Clasament')} title={t('Clasament')} className={active}>
            <Podium />
          </NavLink>
        </span>
        {user && (
          <span data-key="bell" className="flex shrink-0 max-[359px]:hidden [&>div>button]:h-7 [&>div>button]:w-7">
            <NotificationBell />
          </span>
        )}
        <span data-key="install" className="flex shrink-0 empty:hidden max-[359px]:hidden [&>button]:h-7 [&>button]:w-7">
          <InstallButton />
        </span>
      </div>
      {deals && createPortal(<DealsSheet onClose={() => setDeals(false)} />, document.body)}
    </>
  )
}

// "recording" mark: a small red dot inside a thin ring; still (owner, 2026-12-11: the pulsing glow was too busy)
export function LiveMark() {
  return (
    <span className="grid h-4 w-4 place-items-center rounded-full ring-[1.5px] ring-red-400/70">
      <span className="h-2 w-2 rounded-full bg-red-500" />
    </span>
  )
}

export function DealsMark() {
  return (
    <span className="grid h-5 w-5 place-items-center rounded-full bg-gradient-to-br from-rose-500 to-orange-500 text-[10px] font-black tracking-tighter text-white">
      -%
    </span>
  )
}

// "-%": the discount campaign calendar in a bottom sheet (on phones it replaces the LIVE dock's "Reduceri" tab)
function DealsSheet({ onClose }) {
  const t = useT()
  useEffect(() => {
    const escape = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('Reduceri')}
        onClick={(event) => event.stopPropagation()}
        className="live-sheet stay-dark flex h-[80vh] w-full flex-col overflow-hidden rounded-t-3xl text-white"
      >
        <div className="flex items-center gap-3 border-b border-white/10 p-4">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-rose-500 to-orange-500 text-sm font-black text-white">-%</span>
          <span className="text-lg font-bold">{t('Reduceri')}</span>
          <Link to="/campanii" className="ml-auto rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold text-white ring-1 ring-white/15">
            {t('Toate campaniile')}
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Inchide')}
            className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-lg text-white ring-1 ring-white/20"
          >
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <DealCalendar focusable title={false} />
        </div>
      </div>
    </div>
  )
}
