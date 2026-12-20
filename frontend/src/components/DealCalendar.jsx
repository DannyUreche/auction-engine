import { Link } from 'react-router'
import { parseDate } from '../api.js'
import { themeOf, useCampaigns } from '../campaigns.js'
import { calendarLists, progress, startsIn, timeLeft } from '../dealCalendar.js'
import { useNow } from './Countdown.jsx'
import { Icon } from './icons.jsx'

// The seasonal discount calendar like a desk calendar (owner 2026-12-20: the glowing timeline with a coloured
// countdown per campaign looked bad): the running campaign is a card with the time left and how much of it has
// passed, the next ones are dated pages whose month strip wears the campaign's colour. Each one links to its page.

const TZ = 'Europe/Bucharest'
const dayMonth = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', timeZone: TZ })
const monthOnly = new Intl.DateTimeFormat('ro-RO', { month: 'short', timeZone: TZ })
const dayOnly = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', timeZone: TZ })

export const shortDate = (date) => dayMonth.format(date)

// A page of a desk calendar: the month on a strip in the campaign's colour, the day under it. White paper in every look
// (stay-dark keeps the night modes from turning it into a dark surface)
export function DatePage({ date, color, big = false }) {
  return (
    <span className={`stay-dark grid shrink-0 overflow-hidden rounded-lg bg-white text-center shadow-sm ring-1 ring-black/10 ${big ? 'w-16' : 'w-11'}`}>
      <span className={`block font-bold text-black uppercase ${big ? 'py-1 text-[11px]' : 'py-px text-[9px]'}`} style={{ background: color }}>
        {monthOnly.format(date).replace('.', '')}
      </span>
      <span className={`block leading-none font-black text-slate-900 tabular-nums ${big ? 'py-2 text-3xl' : 'py-1.5 text-lg'}`}>{dayOnly.format(date)}</span>
    </span>
  )
}

// How much of a running campaign has passed, as a thin bar (on a dark surface)
export function DealProgress({ start, end, now, className = '' }) {
  return (
    <span className={`block h-1.5 overflow-hidden rounded-full bg-white/15 ${className}`} aria-hidden="true">
      <span className="block h-full rounded-full bg-indigo-400" style={{ width: `${Math.round(progress(start, end, now) * 100)}%` }} />
    </span>
  )
}

function RunningDeal({ campaign, now, tabIndex }) {
  const theme = themeOf(campaign.theme)
  const start = parseDate(campaign.startsAt).getTime()
  const end = parseDate(campaign.endsAt).getTime()
  return (
    <Link
      to={`/campanii/${campaign.slug}`}
      tabIndex={tabIndex}
      className="block rounded-2xl bg-white/[0.07] p-3 ring-1 ring-white/10 transition hover:bg-white/10"
    >
      <span className="flex items-start gap-2.5">
        <Icon name={theme.icon} size={20} className="mt-0.5 shrink-0" />
        <span className="min-w-0 flex-1 text-[15px] leading-snug font-bold text-white">{campaign.name}</span>
        <span className="shrink-0 rounded-md bg-rose-600 px-1.5 py-0.5 text-xs font-black text-white tabular-nums">-{campaign.maxDiscount}%</span>
      </span>
      <span className="deal-meta mt-1 block text-xs text-slate-300">{`pana pe ${shortDate(end)}`}</span>
      <span className="mt-2.5 flex items-center gap-2.5">
        <DealProgress start={start} end={end} now={now} className="min-w-0 flex-1" />
        <span className="shrink-0 text-xs font-semibold text-white tabular-nums">{timeLeft(end - now)}</span>
      </span>
    </Link>
  )
}

function NextDeal({ campaign, now, tabIndex }) {
  const theme = themeOf(campaign.theme)
  const start = parseDate(campaign.startsAt)
  return (
    <li>
      <Link to={`/campanii/${campaign.slug}`} tabIndex={tabIndex} className="flex items-center gap-3 rounded-xl p-1.5 transition hover:bg-white/[0.07]">
        <DatePage date={start} color={theme.neon} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm leading-snug font-semibold text-white">{campaign.name}</span>
          <span className="deal-meta block text-xs text-slate-400">{`${shortDate(start)} - ${shortDate(parseDate(campaign.endsAt))}`}</span>
          <span className="block text-xs text-slate-300">{startsIn(start.getTime() - now)}</span>
        </span>
        <span className="shrink-0 text-sm font-black text-rose-300 tabular-nums">-{campaign.maxDiscount}%</span>
      </Link>
    </li>
  )
}

// The running and the next campaigns, on a dark surface: in the right margin of wide screens (with its title), in the
// LIVE dock's "Reduceri" tab and in the phone header's "-%" sheet (PhoneShortcuts; those two name it already)
export function DealCalendar({ focusable = false, title = true }) {
  const campaigns = useCampaigns()
  const now = useNow()
  const { running, next } = calendarLists(campaigns, now)
  const tabIndex = focusable ? undefined : -1
  return (
    <div className="flex h-full flex-col">
      {title && <p className="px-3 pt-3 pb-1 text-[11px] font-bold tracking-widest text-indigo-200 uppercase">Calendarul reducerilor</p>}
      <div className="margin-scroll min-h-0 flex-1 overflow-y-auto px-3 pt-2 pb-3">
        {campaigns && running.length + next.length === 0 && <p className="text-xs text-slate-400">Nicio reducere programata acum.</p>}
        {running.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-400">Acum</p>
            {running.map((campaign) => (
              <RunningDeal key={campaign.slug} campaign={campaign} now={now} tabIndex={tabIndex} />
            ))}
          </div>
        )}
        {next.length > 0 && (
          <div className={running.length > 0 ? 'mt-5' : ''}>
            <p className="mb-1 text-xs font-semibold text-slate-400">Urmeaza</p>
            <ol className="space-y-0.5">
              {next.slice(0, 8).map((campaign) => (
                <NextDeal key={campaign.slug} campaign={campaign} now={now} tabIndex={tabIndex} />
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  )
}
