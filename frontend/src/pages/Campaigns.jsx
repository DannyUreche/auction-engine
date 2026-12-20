import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, parseDate } from '../api.js'
import { bannerText, themeOf, useCampaigns } from '../campaigns.js'
import { Clock } from '../components/CampaignBanner.jsx'
import { useNow } from '../components/Countdown.jsx'
import ItemCard from '../components/ItemCard.jsx'
import { Icon } from '../components/icons.jsx'
import { DatePage, DealProgress } from '../components/DealCalendar.jsx'
import { calendarLists, startsIn } from '../dealCalendar.js'
import { Alert, EmptyState, Loading } from '../components/ui.jsx'

const dayFormat = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', timeZone: 'Europe/Bucharest' })
const period = (c) => `${dayFormat.format(parseDate(c.startsAt))} - ${dayFormat.format(parseDate(c.endsAt))}`

// /campanii: the year's discount calendar, drawn like the desk calendar of the "-%" sheet (owner 2026-12-20: redone) -
// the running campaign inside the page's dark header, the next ones as dated cards, how it works, the ended ones
export default function Campaigns() {
  const campaigns = useCampaigns()
  const now = useNow()
  if (!campaigns) return <Loading />
  const { running, next } = calendarLists(campaigns, now)
  const ended = campaigns.filter((c) => c.state === 'ENDED')

  return (
    <div className="space-y-10">
      <section className="stay-dark overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-violet-900 to-fuchsia-900 px-5 py-8 text-white shadow-xl sm:px-10 sm:py-10">
        <h1 className="text-3xl font-black sm:text-4xl">Calendarul reducerilor</h1>
        <p className="mt-3 max-w-2xl text-slate-300">
          De Black Friday, Craciun, Paste si alte sarbatori, vanzatorii pun pretul „Cumpara acum” mai jos. Reducerea porneste si se opreste
          singura; licitatia merge mai departe normal, deci poti si licita, si cumpara direct mai ieftin
        </p>
        {running.map((c) => (
          <div key={c.id} className="mt-8 rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/10 sm:p-6">
            <CampaignFacts campaign={c} now={now} link />
          </div>
        ))}
      </section>

      <section>
        <h2 className="text-xl font-bold text-slate-900">Urmeaza</h2>
        {next.length === 0 ? (
          <p className="mt-2 text-slate-600">Nicio campanie programata in urmatoarele 12 luni.</p>
        ) : (
          <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {next.map((c) => {
              const theme = themeOf(c.theme)
              const start = parseDate(c.startsAt)
              return (
                <li key={c.id}>
                  <Link
                    to={`/campanii/${c.slug}`}
                    className="flex h-full gap-4 rounded-2xl bg-white/85 p-4 shadow-sm ring-1 ring-slate-200/80 transition hover:ring-indigo-400"
                  >
                    <DatePage date={start} color={theme.neon} big />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-slate-900">{c.name}</span>
                        <span className="shrink-0 rounded-md bg-rose-600 px-1.5 py-0.5 text-xs font-black text-white tabular-nums">-{c.maxDiscount}%</span>
                      </span>
                      <span className="mt-0.5 block text-sm text-slate-600">{period(c)}</span>
                      <span className="block text-sm font-semibold text-slate-800">{startsIn(start.getTime() - now)}</span>
                      {c.items > 0 && <span className="block text-sm text-slate-600">{`${c.items} inscrise`}</span>}
                      <span className="mt-2 line-clamp-2 block text-sm text-slate-600">{c.description}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ol>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          ['gavel', 'Vinzi ceva?', 'Deschide pagina obiectului tau si alege campania si reducerea in cardul „Campanii de reduceri”. Obiectul are nevoie de un pret „Cumpara acum”.'],
          ['bell', 'Cumperi?', 'Urmareste obiectele care iti plac: cand incepe campania primesti o notificare daca vreunul s-a ieftinit.'],
          ['shield', 'Corect pentru toti', 'Doar pretul „Cumpara acum” scade. Ofertele deja date raman valabile, iar dupa campanie pretul initial revine singur.'],
        ].map(([icon, title, text]) => (
          <div key={title} className="rounded-2xl bg-white/85 p-5 shadow-sm ring-1 ring-slate-200/80">
            <Icon name={icon} size={26} />
            <h3 className="mt-3 font-semibold text-slate-900">{title}</h3>
            <p className="mt-1 text-sm text-slate-600">{text}</p>
          </div>
        ))}
      </section>

      {ended.length > 0 && (
        <section>
          <h2 className="text-lg font-bold text-slate-900">Incheiate recent</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {ended.map((c) => (
              <Link key={c.id} to={`/campanii/${c.slug}`} className="rounded-full bg-white px-3 py-1.5 text-sm text-slate-700 shadow-sm ring-1 ring-slate-300 hover:ring-indigo-400">
                {c.name} · {period(c)}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

// /campanii/:slug: one campaign with its discounted items
export function CampaignPage() {
  const { slug } = useParams()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const now = useNow()
  useEffect(() => {
    setData(null)
    api(`/campaigns/${encodeURIComponent(slug)}`, { auth: false })
      .then(setData)
      .catch((err) => setError(err.message))
  }, [slug])

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Loading />
  const { campaign } = data
  // While running, only the items whose discount is live (bids may already have passed the discounted price)
  const items = campaign.state === 'RUNNING' ? data.items.filter((i) => i.applied || !i.item.active) : data.items
  const active = items.filter((i) => i.item.active)
  return (
    <div className="space-y-8">
      <Link to="/campanii" className="text-sm font-medium text-slate-600 hover:text-indigo-700">
        ← Calendarul reducerilor
      </Link>
      <section className="stay-dark overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-violet-900 to-fuchsia-900 px-5 py-8 text-white shadow-xl sm:px-10">
        <CampaignFacts campaign={campaign} now={now} heading="h1" />
      </section>
      {items.length === 0 ? (
        <EmptyState title={campaign.state === 'ENDED' ? 'Campania s-a incheiat' : 'Niciun obiect inscris inca'}>
          {campaign.state === 'ENDED'
            ? 'Vezi calendarul pentru urmatoarele reduceri.'
            : 'Vinzi ceva? Inscrie-l din pagina obiectului, in cardul „Campanii de reduceri”.'}
        </EmptyState>
      ) : (
        <section>
          <h2 className="text-xl font-bold text-slate-900">
            {campaign.state === 'UPCOMING' ? 'Obiecte care vor fi reduse' : campaign.state === 'RUNNING' ? 'La reducere acum' : 'Obiectele campaniei'}
            <span className="ml-2 text-base font-normal text-slate-600">{active.length} active</span>
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-x-2.5 gap-y-4 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {items.map(({ item, discountPercent }, i) => (
              <div key={item.id} className="relative">
                <ItemCard item={item} index={i} />
                {campaign.state === 'UPCOMING' && (
                  <span className="absolute top-14 left-3 z-20 rounded-full bg-slate-900/80 px-2.5 py-0.5 text-xs font-bold text-white backdrop-blur">
                    -{discountPercent}% de la {dayFormat.format(parseDate(campaign.startsAt))}
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

// One campaign on a dark surface: its first and last day as calendar pages, the name, how much is off, the clock
function CampaignFacts({ campaign, now, link = false, heading: Heading = 'h2' }) {
  const theme = themeOf(campaign.theme)
  const start = parseDate(campaign.startsAt)
  const end = parseDate(campaign.endsAt)
  const running = campaign.state === 'RUNNING'
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-6">
      <div className="flex items-center gap-2" role="img" aria-label={period(campaign)}>
        <DatePage date={start} color={theme.neon} big />
        <span aria-hidden="true" className="text-xl text-slate-400">–</span>
        <DatePage date={end} color={theme.neon} big />
      </div>
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-300">
          <Icon name={theme.icon} size={18} />
          {running ? 'In desfasurare' : campaign.state === 'UPCOMING' ? 'Programata' : 'Incheiata'}
        </p>
        <Heading className="mt-1 text-2xl font-black sm:text-3xl">{campaign.name}</Heading>
        <p className="mt-1 text-slate-300">{bannerText(campaign.description)}</p>
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-300">
          <span className="rounded-md bg-rose-600 px-2 py-0.5 font-black text-white tabular-nums">-{campaign.maxDiscount}%</span>
          la „Cumpara acum” · {campaign.items} {campaign.items === 1 ? 'obiect' : 'obiecte'}
        </p>
        {link && (
          <Link to={`/campanii/${campaign.slug}`} className="mt-5 inline-flex rounded-xl bg-white px-5 py-2.5 font-bold text-slate-900 shadow-lg">
            Vezi reducerile
          </Link>
        )}
      </div>
      {campaign.state !== 'ENDED' && (
        <div className="w-full sm:w-auto">
          <Clock ms={(running ? end : start) - now} label={running ? 'se termina in' : 'incepe in'} />
          {running && <DealProgress start={start.getTime()} end={end.getTime()} now={now} className="mt-3" />}
        </div>
      )}
    </div>
  )
}
