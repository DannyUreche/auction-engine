import { Link } from 'react-router'
import { useT } from '../i18n.jsx'
import { useWatchlist } from '../watchlist.jsx'
import { Icon } from './icons.jsx'

// Heart in the header (before RO/EN): the listings the user follows ("Urmarite" tab of the account), with their
// number. Visitors go to the login page and come back to the list afterwards (from 640 px up: a 320 px phone
// has no room next to the login links).
export default function FavoritesButton({ user }) {
  const t = useT()
  const { items } = useWatchlist() ?? {}
  const count = user ? items?.length ?? 0 : 0
  const label = count > 0 ? `${t('Anunturi favorite')} (${count})` : t('Anunturi favorite')
  return (
    <Link
      to={user ? '/account?tab=watched' : '/login'}
      state={user ? undefined : { from: '/account?tab=watched' }}
      aria-label={label}
      title={label}
      className={`relative h-9 w-9 shrink-0 place-items-center rounded-full bg-white/80 text-slate-600 ring-1 ring-slate-200 transition hover:text-rose-600 hover:ring-rose-300 ${user ? 'grid' : 'hidden sm:grid'}`}
    >
      <Icon name="heart" size={20} />
      {count > 0 && (
        <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 px-1 text-[10px] font-bold text-white shadow-md">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  )
}
