import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, formatDate, parseDate } from '../api.js'
import { bannerText, themeOf, useCampaigns } from '../campaigns.js'
import { Clock } from '../components/CampaignBanner.jsx'
import { useNow } from '../components/Countdown.jsx'
import ItemCard from '../components/ItemCard.jsx'
import { Icon } from '../components/icons.jsx'
import { Alert, EmptyState, Loading } from '../components/ui.jsx'

const dayFormat = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', timeZone: 'Europe/Bucharest' })
const period = (c) => `${dayFormat.format(parseDate(c.startsAt))} - ${dayFormat.format(parseDate(c.endsAt))}`

// /campanii: the year's discount calendar - the running campaign, the next ones and how sellers take part
export default function Campaigns() {
  const campaigns = useCampaigns()
  const now = useNow()
  if (!campaigns) return <Loading />
  const running = campaigns.filter((c) => c.state === 'RUNNING')
  const upcoming = campaigns.filter((c) => c.state === 'UPCOMING')
  const ended = campaigns.filter((c) => c.state === 'ENDED')

  return (
    <div className="space-y-8">
      <section className="stay-dark relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-violet-900 to-fuchsia-900 px-6 py-10 text-white shadow-xl sm:px-10">
        <div className="pointer-events-none absolute -top-20 right-0 h-64 w-64 rounded-full bg-amber-400/20 blur-3xl" />
        <p className="text-xs font-semibold tracking-[0.2em] text-indigo-200 uppercase">Reduceri programate</p>
        <h1 className="mt-2 text-3xl font-black sm:text-4xl">Calendarul reducerilor</h1>
        <p className="mt-3 max-w-2xl text-indigo-100">
          De Black Friday, Craciun, Paste si alte sarbatori, vanzatorii pun pretul „Cumpara acum” mai jos. Reducerea porneste si se opreste
          singura; licitatia merge mai departe normal, deci poti si licita, si cumpara direct mai ieftin
        </p>
      </section>

      {running.map((c) => (
        <CampaignHero key={c.id} campaign={c} now={now} link />
      ))}

      <section>
        <h2 className="text-xl font-bold text-slate-900">Urmeaza</h2>
        {upcoming.length === 0 ? (
          <p className="mt-2 text-slate-600">Nicio campanie programata in urmatoarele 12 luni.</p>
        ) : (
          <ol className="relative mt-4 space-y-3 border-l-2 border-indigo-200 pl-6">
            {upcoming.map((c, i) => {
              const theme = themeOf(c.theme)
              const days = Math.ceil((parseDate(c.startsAt).getTime() - now) / 86_400_000)
              return (
                <li key={c.id} className="animate-fade-up relative" style={{ animationDelay: `${i * 50}ms` }}>
                  <span className={`absolute top-4 -left-[35px] grid h-6 w-6 place-items-center rounded-full bg-gradient-to-br ring-4 ring-white ${theme.badge}`}>
                    <Icon name={theme.icon} size={13} mono />
                  </span>
                  <Link
                    to={`/campanii/${c.slug}`}
                    className="block gap-x-6 rounded-2xl bg-white/85 p-4 sm:flex sm:items-center shadow-sm ring-1 ring-slate-200/80 transition hover:ring-indigo-300"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">{c.name}</p>
                      <p className="text-sm text-slate-600">{c.description}</p>
                    </div>
                    <div className="mt-2 text-sm sm:mt-0 sm:text-right">
                      <p className="font-semibold text-slate-800">{period(c)}</p>
                      <p className="text-slate-600">
                        {days <= 1 ? 'incepe maine' : `peste ${days} zile`} · pana la -{c.maxDiscount}%{c.items > 0 && ` · ${c.items} inscrise`}
                      </p>
                    </div>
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
      <CampaignHero campaign={campaign} now={now} />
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

function CampaignHero({ campaign, now, link = false }) {
  const theme = themeOf(campaign.theme)
  const running = campaign.state === 'RUNNING'
  const target = parseDate(running ? campaign.endsAt : campaign.startsAt).getTime()
  return (
    <section className={`stay-dark relative overflow-hidden rounded-3xl bg-gradient-to-br ${theme.hero} px-6 py-8 text-white shadow-xl sm:px-10`}>
      <span className={`pointer-events-none absolute -top-20 -right-16 h-72 w-72 rounded-full blur-3xl ${theme.glow}`} />
      <div className="relative flex flex-wrap items-center justify-between gap-6">
        <div className="max-w-xl">
          <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.2em] text-white/70 uppercase">
            <Icon name={theme.icon} size={18} />
            {running ? 'In desfasurare' : campaign.state === 'UPCOMING' ? 'Programata' : 'Incheiata'} · {period(campaign)}
          </p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">{campaign.name}</h1>
          <p className="mt-2 text-white/85">{bannerText(campaign.description)}</p>
          <p className="mt-3 text-sm text-white/75">
            Pana la -{campaign.maxDiscount}% la „Cumpara acum” · {campaign.items} {campaign.items === 1 ? 'obiect' : 'obiecte'} · se termina pe{' '}
            {formatDate(campaign.endsAt)}
          </p>
          {link && (
            <Link to={`/campanii/${campaign.slug}`} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 font-bold text-slate-900 shadow-lg">
              Vezi reducerile <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
        {campaign.state !== 'ENDED' && <Clock ms={target - now} label={running ? 'se termina in' : 'incepe in'} />}
      </div>
    </section>
  )
}
