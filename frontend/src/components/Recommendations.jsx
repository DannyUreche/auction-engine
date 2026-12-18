import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { Icon } from './icons.jsx'
import ItemCard from './ItemCard.jsx'
import { useT } from '../i18n.jsx'

const KIND_ICONS = { SIMILAR: 'sparkles', CATEGORY: 'heart', POPULAR: 'bolt', EXPLORE: 'globe' }

// Under a recommended card: why it was picked
export function FeedReason({ entry }) {
  return (
    <p className="flex items-start gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs text-indigo-900 ring-1 ring-indigo-100">
      <Icon name={KIND_ICONS[entry.kind] ?? 'sparkles'} size={14} className="mt-px shrink-0" /> {entry.reason}
    </p>
  )
}

// What the feed learned: top categories (share) and words
export function InterestChips({ feed }) {
  if (!feed.personalized) return null
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="font-semibold text-slate-700">Interesele tale:</span>
      {feed.categories.map((c) => (
        <span key={c.label} className="rounded-full bg-white px-2.5 py-1 font-semibold text-slate-800 shadow-sm ring-1 ring-slate-300">
          {c.label} <span className="font-normal text-slate-600 tabular-nums">{Math.round(c.share)}%</span>
        </span>
      ))}
      {feed.words.map((w) => (
        <span key={w} className="rounded-full bg-indigo-50 px-2 py-1 font-medium text-indigo-800 ring-1 ring-indigo-100">
          #{w}
        </span>
      ))}
    </div>
  )
}

// Home page "Pentru tine": the first 6 items of the personal feed (logged-in users only)
export default function Recommendations() {
  const t = useT()
  const { user } = useAuth()
  const [feed, setFeed] = useState(null)

  useEffect(() => {
    if (!user) {
      setFeed(null)
      return
    }
    api('/feed?size=5')
      .then(setFeed)
      .catch(() => setFeed(null))
  }, [user])

  if (!user || !feed || feed.items.length === 0) return null
  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <Icon name="sparkles" size={22} /> {t('Pentru tine')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {feed.personalized
              ? t('Invata din ce deschizi, urmaresti si licitezi: cu cat te uiti mai mult la ceva, cu atat apare mai des.')
              : t('Licitatiile populare acum. Deschide cateva obiecte si lista se potriveste gusturilor tale.')}
          </p>
        </div>
        <Link to="/pentru-tine" className="text-sm font-semibold text-indigo-700 hover:underline">
          {t('Vezi tot')} →
        </Link>
      </div>
      <div className="mt-3">
        <InterestChips feed={feed} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-2.5 gap-y-4 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {feed.items.map((entry, index) => (
          <ItemCard key={entry.item.id} item={entry.item} index={index} extra={<FeedReason entry={entry} />} />
        ))}
      </div>
    </section>
  )
}
