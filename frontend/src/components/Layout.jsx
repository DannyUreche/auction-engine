import { useRef } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { transitionClick } from '../viewTransition.js'
import { ScrollProgress, useRevealObserver } from '../reveal.jsx'
import { useAuth } from '../auth.jsx'
import { useLiveConnection } from '../events.jsx'
import { formatPrice } from '../api.js'
import { useWallet } from '../wallet.js'
import { Icon } from './icons.jsx'
import MarginPanels from './MarginPanels.jsx'
import CompareTray from './CompareTray.jsx'
import FeedbackButton from './FeedbackButton.jsx'
import CurrencyButton from './CurrencyButton.jsx'
import FavoritesButton from './FavoritesButton.jsx'
import Backdrop from './Backdrop.jsx'
import InstallButton from './InstallButton.jsx'
import NotificationBell from './NotificationBell.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import UserMenu from './UserMenu.jsx'
import HistoryButtons from './HistoryButtons.jsx'
import BottomNav from './BottomNav.jsx'
import PhoneShortcuts from './PhoneShortcuts.jsx'
import DbWarningBar from './DbWarningBar.jsx'
import OutageBanner from './OutageBanner.jsx'
import { LanguageToggle, useT } from '../i18n.jsx'
import { PHONE, useMedia } from '../useMedia.js'

// Header links switch pages with a short cross-fade (the header itself stays put: view-transition-name site-header)
function NavItem({ to, children }) {
  const navigate = useNavigate()
  return (
    <NavLink
      to={to}
      end
      onClick={transitionClick(navigate, to)}
      className={({ isActive }) =>
        `relative rounded-lg px-2 py-2 text-sm font-medium whitespace-nowrap transition xl:px-2.5 ${
          isActive
            ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200'
            : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
        }`
      }
    >
      {children}
    </NavLink>
  )
}

// compact: pe telefon se vede doar iconita (textul apare de la ecrane mai late)
export function Logo({ dark = false, compact = false }) {
  return (
    <span className={`flex items-center gap-2.5 text-lg font-bold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-lg shadow-indigo-500/30">
        <Icon name="gavel" size={20} mono />
      </span>
      <span translate="no" className={`whitespace-nowrap ${compact ? 'hidden sm:inline' : ''}`}>
        Licitatii<span className="text-indigo-500">.live</span>
      </span>
    </span>
  )
}

// Bara de sus + continutul paginii curente, peste fundalul animat
export default function Layout() {
  useRevealObserver()
  const { user, loading, logout } = useAuth()
  const location = useLocation()
  const home = location.pathname === '/'
  // The page content fades in when you go to another page, not on the first load: the page's largest paint (LCP) is
  // inside <main>, and an element at opacity 0 only counts once it shows, which on a phone came after all the work
  // that followed the first paint. Sticky, so a re-render of the first page never starts the fade on it.
  const firstPath = useRef(location.pathname)
  const navigated = useRef(false)
  if (location.pathname !== firstPath.current) navigated.current = true
  const t = useT()
  // Parts that only one kind of screen shows are only built there (CSS used to hide them after React had built them
  // all: on a phone the desktop menu, the tablet link row and a second bell, install button and theme switch)
  const phone = useMedia(PHONE)
  const wide = useMedia('(min-width: 1280px)')

  function handleLogout() {
    logout()
    // Reincarcare completa pe pagina principala: altfel o pagina protejata (ex: Contul meu)
    // apuca sa redirectioneze la login inainte de navigare, iar starea aplicatiei e oricum golita
    window.location.assign('/')
  }

  return (
    // page-scroll: on phones this box scrolls instead of the document (see src/pageScroll.js)
    <div className="page-scroll flex min-h-screen flex-col">
      {/* First thing for keyboard users: jump over the header */}
      <a
        href="#continut"
        className="sr-only z-50 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white shadow-lg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t('Sari la continut')}
      </a>
      <ScrollProgress />
      <Backdrop />
      <MarginPanels />
      <CompareTray />
      {!phone && <FeedbackButton />}
      <CurrencyButton />
      {phone && <BottomNav />}

      <header style={{ viewTransitionName: 'site-header' }} className="sticky top-0 z-20 border-b border-white/60 bg-white/60 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-1.5 px-3 max-[359px]:gap-1 max-[359px]:px-2.5 sm:gap-5 sm:px-6">
          <Link to="/" aria-label="Licitatii.live - pagina principala" className="shrink-0">
            <Logo compact />
          </Link>
          {/* phones: the arrows come first, then the logo (owner, 2026-12-11) */}
          <HistoryButtons className="flex shrink-0 max-sm:order-first max-sm:gap-0.5 max-sm:[&_button]:h-7 max-sm:[&_button]:w-7" />

          {wide && (
            <nav className="hidden items-center gap-1 xl:flex">
              <NavItem to="/cauta">{t('Cauta')}</NavItem>
              <NavItem to="/sell">{t('Vinde un obiect')}</NavItem>
              <NavItem to="/live">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" /> Live
                </span>
              </NavItem>
              <NavItem to="/clasament">{t('Clasament')}</NavItem>
              <NavItem to="/ofertele-mele">{t('Ofertele mele')}</NavItem>
              {user?.admin && <NavItem to="/admin">Admin</NavItem>}
            </nav>
          )}

          <div className="ml-auto flex min-w-0 items-center gap-1 max-sm:flex-1 max-sm:justify-end sm:gap-3">
            {phone && <PhoneShortcuts />}
            {/* on phones the heart, RO/EN, install, day/night and the bell are among the round PhoneShortcuts (the
                bell can move to the Profil menu there) */}
            {!phone && (
              <>
                <div className="hidden sm:contents">
                  <FavoritesButton user={user} />
                </div>
                <div className="hidden items-center gap-3 sm:flex">
                  <LanguageToggle />
                  <InstallButton />
                  <ThemeToggle />
                </div>
                <div className="hidden sm:block">
                  <NotificationBell />
                </div>
              </>
            )}
            <LiveStatus />

            {user ? (
              <>
                {wide && <WalletChip user={user} />}
                {!phone && (
                  <div className="hidden sm:block">
                    <UserMenu user={user} onLogout={handleLogout} />
                  </div>
                )}
              </>
            ) : (
              !loading &&
              !phone && (
                <div className="hidden items-center gap-3 sm:flex">
                  {/* Dupa login, vizitatorul revine pe pagina pe care era */}
                  <Link
                    to="/login"
                    state={{ from: location.pathname }}
                    className="rounded-lg px-2 py-2 text-sm font-medium whitespace-nowrap text-slate-600 hover:bg-white/70 hover:text-slate-900 sm:px-3"
                  >
                    <span className="sm:hidden">{t('Intra')}</span>
                    <span className="hidden sm:inline">{t('Intra in cont')}</span>
                  </Link>
                  <Link
                    to="/register"
                    className="rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-2 text-sm whitespace-nowrap font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:shadow-lg hover:shadow-indigo-500/40"
                  >
                    <span className="sm:hidden">{t('Cont nou')}</span>
                    <span className="hidden sm:inline">{t('Creeaza cont')}</span>
                  </Link>
                </div>
              )
            )}
          </div>
        </div>

        {/* Tablets: the links in a row that scrolls sideways (phones have the bottom bar, computers the menu above) */}
        {!phone && !wide && (
        <div className="hidden items-center border-t border-white/60 sm:flex xl:hidden">
          <nav className="nav-scroll flex min-w-0 flex-1 gap-1 overflow-x-auto px-3 py-2 sm:px-4">
            <NavItem to="/cauta">{t('Cauta')}</NavItem>
            <NavItem to="/sell">{t('Vinde')}</NavItem>
            <NavItem to="/live">Live</NavItem>
            <NavItem to="/clasament">{t('Clasament')}</NavItem>
            <NavItem to="/ofertele-mele">{t('Ofertele mele')}</NavItem>
            {user?.admin && <NavItem to="/piata">{t('Piata')}</NavItem>}
            <NavItem to="/campanii">{t('Reduceri')}</NavItem>
            <NavItem to="/despre">{t('Despre')}</NavItem>
            {user?.admin && <NavItem to="/admin">Admin</NavItem>}
          </nav>
        </div>
        )}
      </header>

      {/* key: la schimbarea paginii, continutul apare cu o animatie scurta */}
      <OutageBanner />
      {user?.admin && <DbWarningBar />}
      {/* grow shrink-0, not flex-1: on phones .page-scroll is one screen tall, and with a zero basis and min-h-svh the
          box was cut to one screen while the page ran on past it - the footer sat over the home page and the bottom
          padding (room for the bottom bar) ended up mid-page */}
      <main id="continut" tabIndex={-1} key={location.pathname} className={`mx-auto min-h-svh w-full max-w-6xl grow shrink-0 px-4 py-8 outline-none sm:px-6 ${navigated.current ? 'animate-fade-in' : ''} ${home ? '' : 'pb-40 sm:pb-24'}`}>
        <Outlet />
      </main>

      {/* the footer only on the home page (owner, 2026-12-11); elsewhere main keeps its bottom padding instead.
          pb-24: the fixed Feedback / LIVE buttons sit over the bottom of the page, the last line stays above them */}
      {home && (
      <footer className="border-t border-slate-200/70 bg-white/50 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 pt-8 pb-40 sm:flex-row sm:pb-24 sm:items-center sm:justify-between sm:px-6">
          <div>
            <Logo />
            <p className="mt-2 text-xs text-slate-500">
              {t('Licitatii in timp real · oferte instant · castigator stabilit automat ·')}{' '}
              <Link to="/despre" className="font-medium text-indigo-600 hover:underline">
                {t('Despre proiect')}
              </Link>
              {' · '}
              <Link to="/ajutor" className="font-medium text-indigo-600 hover:underline">
                {t('Contact si ajutor')}
              </Link>
              {' · '}
              {user?.admin && (
                <>
                  <Link to="/piata" className="font-medium text-indigo-600 hover:underline">
                    {t('Piata in cifre')}
                  </Link>
                  {' · '}
                </>
              )}
              <Link to="/confidentialitate" className="font-medium text-indigo-600 hover:underline">
                {t('Confidentialitate')}
              </Link>
              {' · '}
              <Link to="/termeni" className="font-medium text-indigo-600 hover:underline">
                {t('Termeni')}
              </Link>
              {' · '}
              <Link to="/intrebari" className="font-medium text-indigo-600 hover:underline">
                {t('Intrebari frecvente')}
              </Link>
              {' · '}
              <Link to="/accesibilitate" className="font-medium text-indigo-600 hover:underline">
                {t('Accesibilitate')}
              </Link>
              {' · '}
              <Link to="/transparenta" className="font-medium text-indigo-600 hover:underline">
                {t('Transparenta')}
              </Link>
              {' · '}
              <Link to="/status" className="font-medium text-indigo-600 hover:underline">
                Status
              </Link>
              {' · '}
              <Link to="/campanii" className="font-medium text-indigo-600 hover:underline">
                {t('Reduceri')}
              </Link>
              {' · '}
              <Link to="/aplicatie" className="font-medium text-indigo-600 hover:underline">
                {t('Aplicatia')}
              </Link>
            </p>
            <p className="mt-2 text-xs text-slate-500">
              © {COPYRIGHT_YEARS} DannyUreche. {t('Toate drepturile rezervate.')}
            </p>
          </div>
        </div>
      </footer>
      )}
    </div>
  )
}

// The site and its code are all rights reserved (LICENSE in the repository)
const COPYRIGHT_SINCE = 2026
const COPYRIGHT_YEARS =
  new Date().getFullYear() > COPYRIGHT_SINCE ? `${COPYRIGHT_SINCE}-${new Date().getFullYear()}` : `${COPYRIGHT_SINCE}`

// Money available for bids, in the header (opens the wallet tab of the account page)
// Conexiunea live e una singura pe pagina (vezi events.jsx); aici doar ii afisam starea. Its own component: only it
// re-renders when the connection opens or drops, not the whole layout around every page.
function LiveStatus() {
  const live = useLiveConnection()
  const t = useT()
  return (
    <span
      title={t(live ? 'Conectat: preturile se actualizeaza instant' : 'Se reconecteaza...')}
      className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 2xl:flex"
    >
      <span className={`h-2 w-2 rounded-full ${live ? 'animate-pulse bg-emerald-500' : 'bg-slate-300'}`} />
      {live ? 'Live' : t('Offline')}
    </span>
  )
}

function WalletChip({ user }) {
  const { wallet } = useWallet(user)
  const t = useT()
  if (!wallet) return null
  return (
    <Link
      to="/account?tab=wallet"
      title={t('Portofelul tau (disponibil pentru oferte)')}
      className="hidden items-center gap-1.5 rounded-full bg-white/80 py-1 pr-3 pl-1.5 text-sm font-semibold text-slate-800 ring-1 ring-slate-200 transition hover:ring-indigo-300 xl:flex"
    >
      <Icon name="wallet" size={20} />
      {formatPrice(wallet.available)}
    </Link>
  )
}
