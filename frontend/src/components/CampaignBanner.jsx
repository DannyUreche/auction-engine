import { Link } from 'react-router'
import { parseDate } from '../api.js'
import { themeOf, useCampaigns, bannerText } from '../campaigns.js'
import { useNow } from './Countdown.jsx'
import { Icon } from './icons.jsx'

// Home page: the running campaign (themed strip with a live countdown) or, within 3 weeks, the next one
export default function CampaignBanner() {
  const campaigns = useCampaigns()
  const now = useNow()
  if (!campaigns) return null
  const running = campaigns.find((c) => c.state === 'RUNNING' && parseDate(c.endsAt).getTime() > now)
  const next = campaigns.find((c) => c.state === 'UPCOMING' && parseDate(c.startsAt).getTime() - now < 21 * 86_400_000)
  const campaign = running ?? next
  if (!campaign) return null
  const theme = themeOf(campaign.theme)
  const target = parseDate(running ? campaign.endsAt : campaign.startsAt).getTime()

  return (
    <Link
      to={`/campanii/${campaign.slug}`}
      className={`stay-dark group relative mt-6 block animate-fade-up overflow-hidden rounded-3xl bg-gradient-to-r ${theme.hero} px-6 py-5 text-white shadow-xl ring-1 ring-white/10 transition hover:-translate-y-0.5 sm:px-8`}
    >
      <span className={`pointer-events-none absolute -top-16 -right-10 h-48 w-48 rounded-full blur-3xl ${theme.glow}`} />
      <span className="pointer-events-none absolute -bottom-20 left-1/4 h-40 w-40 rounded-full bg-white/10 blur-3xl" />
      <div className="relative flex flex-wrap items-center gap-x-8 gap-y-4">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/20">
          <Icon name={theme.icon} size={32} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-[0.2em] text-white/70 uppercase">{running ? 'Campanie in desfasurare' : 'Urmeaza'}</p>
          <p className="text-2xl font-black">{campaign.name}</p>
          <p className="text-sm text-white/80">
            {running
              ? `${campaign.items} ${campaign.items === 1 ? 'obiect' : 'obiecte'} cu „Cumpara acum” redus pana la ${campaign.maxDiscount}%`
              : bannerText(campaign.description)}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <Clock ms={target - now} label={running ? 'se termina in' : 'incepe in'} />
          <span className="hidden items-center gap-1 rounded-xl bg-white px-4 py-2 text-sm font-bold text-slate-900 shadow-lg transition group-hover:gap-2 sm:inline-flex">
            {running ? 'Vezi reducerile' : 'Calendarul campaniilor'} <span aria-hidden="true">→</span>
          </span>
        </div>
      </div>
    </Link>
  )
}

export function Clock({ ms, label }) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const parts = [
    [Math.floor(total / 86400), 'zile'],
    [Math.floor((total % 86400) / 3600), 'ore'],
    [Math.floor((total % 3600) / 60), 'min'],
    [total % 60, 'sec'],
  ]
  return (
    <div className="text-center">
      <p className="text-[10px] font-semibold tracking-widest text-white/70 uppercase">{label}</p>
      <div className="mt-1 flex gap-1.5" role="timer" aria-label={`${label} ${parts.map(([v, u]) => `${v} ${u}`).join(' ')}`}>
        {parts.map(([value, unit]) => (
          <span key={unit} className="min-w-11 rounded-lg bg-black/30 px-1.5 py-1 ring-1 ring-white/15">
            <span className="block text-lg leading-none font-black tabular-nums">{String(value).padStart(2, '0')}</span>
            <span className="text-[10px] text-white/70">{unit}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
