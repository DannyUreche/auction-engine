import AiSearch from '../components/AiSearch.jsx'
import { lazy, memo, startTransition, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, fetchStats } from '../api.js'
import { useAuth } from '../auth.jsx'
import { attributeText, locateSubcategory, useAttributes, useCategories, useCategoryTree } from '../categories.js'
import { CategoryMenuButton, MultiChoiceButton, RangeButton } from '../components/CategoryMenu.jsx'
import ItemCard from '../components/ItemCard.jsx'
import CountUp from '../components/CountUp.jsx'
import FeaturedAuctionSection from '../components/FeaturedAuction.jsx'
import LiveNowBannerSection from '../components/LiveNowBanner.jsx'
import CampaignBannerSection from '../components/CampaignBanner.jsx'
import MarketPulseSection from '../components/MarketPulse.jsx'
import HowItWorksSection from '../components/HowItWorks.jsx'
import { magnetic } from '../motion.js'
import { ActivityToasts as ActivityToastsLayer, RoomBackdrop as RoomBackdropLayer } from '../components/AuctionRoom.jsx'
import RecommendationsSection from '../components/Recommendations.jsx'
import { Icon } from '../components/icons.jsx'
import { Alert, Button, CardSkeleton, EmptyState, Input, Select } from '../components/ui.jsx'
import { isItemChange, useAuctionEvents } from '../events.jsx'
import { throttle } from '../throttle.js'
import Hero3DScene from '../hero/Hero3D.jsx'
import { useT } from '../i18n.jsx'
import { useNear, WhenNear } from '../reveal.jsx'
import { PHONE, useMedia } from '../useMedia.js'
import { COUNTIES } from '../counties.js'
import SaveSearchButton from '../components/SaveSearchButton.jsx'
import SearchHint from '../components/SearchHint.jsx'
import { pageWatched, pollWhileVisible } from '../pollVisible.js'
import { changeListings } from '../liveListings.js'

const SORTS = {
  ending: { label: 'Se termina curand' },
  'price-asc': { label: 'Pret crescator' },
  'price-desc': { label: 'Pret descrescator' },
  newest: { label: 'Cele mai noi' },
}

// Auction type filter: [key, label, icon]
const TYPES = [
  ['buy', 'Cu Cumpara acum', 'bolt'],
  ['dutch', 'Olandeze', 'trendDown'],
  ['today', 'Se termina azi', 'hourglass'],
  ['soon', 'Incep curand', 'timer'],
]

// The map carries ~130 KB of county outlines: its own chunk, fetched when its section comes near (CountySection)
const CountyMap = lazy(() => import('../map/CountyMap.jsx'))
// The sections that don't depend on the page's own data are memoized: the home page re-renders whenever one of its
// requests answers (results, carousel, counties, numbers, categories), and re-rendering everything each time made
// long tasks right after the first paint on phones (Lighthouse TBT)
const FeaturedAuction = memo(FeaturedAuctionSection)
const LiveNowBanner = memo(LiveNowBannerSection)
const CampaignBanner = memo(CampaignBannerSection)
const MarketPulse = memo(MarketPulseSection)
const HowItWorks = memo(HowItWorksSection)
const ActivityToasts = memo(ActivityToastsLayer)
const RoomBackdrop = memo(RoomBackdropLayer)
const Recommendations = memo(RecommendationsSection)
const Hero3D = memo(Hero3DScene)

const PAGE_SIZE = 50 // owner, 2026-12-12: 50 on the first page; rows of 5 and 2 stay full

// /items/search URL for the filters and one page of results (the server does the filtering, see ItemSearchService)
function searchUrl(filters, page, size = PAGE_SIZE) {
  const params = new URLSearchParams({ page, size })
  const { cat, sub, q, min, max, county, type, sort } = filters
  if (cat) params.set('cat', cat)
  if (sub) params.set('sub', sub)
  if (county) params.set('county', county)
  if (q.trim()) params.set('q', q.trim())
  if (min) params.set('min', min)
  if (max) params.set('max', max)
  if (type) params.set('type', type)
  if (sort) params.set('sort', sort)
  // characteristics of the chosen group / subcategory: a.<key>=v1,v2 and a.<key>.min / .max
  for (const [key, value] of Object.entries(filters)) if (key.startsWith('a.') && value) params.set(key, value)
  return `/items/search?${params}`
}

// Options of a list characteristic for MultiChoiceButton: the values that have listings (or are chosen), with counts
function attributeOptions(definition, chosen, counts) {
  return definition.options
    .filter((value) => (counts[value] ?? 0) > 0 || chosen.includes(value))
    .map((value) => [value, `${attributeText(definition, value)} (${counts[value] ?? 0})`])
}

// The filters without the characteristic ones (they belong to one group / subcategory)
const withoutAttributes = (filters) => Object.fromEntries(Object.entries(filters).filter(([key]) => !key.startsWith('a.')))

// Typed filters (text, prices, characteristic ranges) wait a moment before asking the server
const typed = (key) => key === 'q' || key === 'min' || key === 'max' || key.endsWith('.min') || key.endsWith('.max')
const typedChange = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].some((key) => typed(key) && (a[key] ?? '') !== (b[key] ?? ''))

export default function Home() {
  const admin = Boolean(useAuth().user?.admin)
  // Results from the server: { items, total, categoryCounts, allCategories, ... }; pages = how many are loaded
  const [result, setResult] = useState(null)
  const [pages, setPages] = useState(1)
  const [loadingMore, setLoadingMore] = useState(false)
  const [heroItems, setHeroItems] = useState(null)
  // All 42 counties with their number of auctions (also the ones with 0)
  const [counties, setCounties] = useState(() => COUNTIES.map((name) => ({ county: name, items: 0 })))
  useEffect(() => {
    api('/items/counties', { auth: false })
      .then((list) => startTransition(() => setCounties(list)))
      .catch(() => {})
  }, [])
  const [error, setError] = useState('')
  const categories = useCategories()
  const tree = useCategoryTree()
  const t = useT()
  const phone = useMedia(PHONE)

  // Filtrele stau in adresa paginii (ex: /?cat=TELEFOANE_GADGETURI&max=500), ca sa poata fi trimise ca link
  // Filtrele sunt tinute local (sursa de adevar) si copiate in adresa paginii (ex: /?cat=TELEFOANE_GADGETURI&max=500),
  // ca un link sa deschida aceleasi filtre. La deschiderea paginii se citesc din adresa.
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useState(() => ({
    cat: params.get('cat') ?? '',
    sub: params.get('sub') ?? '',
    q: params.get('q') ?? '',
    min: params.get('min') ?? '',
    max: params.get('max') ?? '',
    county: params.get('county') ?? '',
    // several types at once: "buy,dutch"
    type: (params.get('type') ?? '').split(',').filter((key) => TYPES.some(([k]) => k === key)).join(','),
    sort: SORTS[params.get('sort')] ? params.get('sort') : 'ending',
    ...Object.fromEntries([...params].filter(([key]) => key.startsWith('a.'))),
  }))
  const { cat: category, sub, q: search, min: minPrice, max: maxPrice, county, type, sort } = filters
  const types = type ? type.split(',') : []
  const place = locateSubcategory(tree, sub)
  const definitions = useAttributes(sub || null).filter((d) => d.kind !== 'TEXT')


  const setFilter = (name, value) => setFilters((current) => ({ ...current, [name]: value }))
  // stable, so the memoized map doesn't re-render with every change of the page
  const pickCounty = useCallback((name) => {
    setFilters((current) => ({ ...current, county: name }))
    if (name) document.getElementById('licitatii')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])
  const clearFilters = () => setFilters((current) => ({ cat: '', sub: '', q: '', min: '', max: '', county: '', type: '', sort: current.sort }))
  // Category or subcategory changed: the characteristic filters of the old one no longer apply
  const pickPlace = (cat, slug) => setFilters((current) => ({ ...withoutAttributes(current), cat, sub: slug }))

  // Typing in the search or price fields waits a moment before asking the server
  const [query, setQuery] = useState(filters)
  useEffect(() => {
    const id = setTimeout(() => setQuery(filters), typedChange(filters, query) ? 300 : 0)
    return () => clearTimeout(id)
  }, [filters]) // eslint-disable-line react-hooks/exhaustive-deps

  // The address follows the filters once they are asked for (query), not on every key: a new address is a router
  // navigation that re-renders the whole app, header included, which on a slow phone delayed each typed letter
  useEffect(() => {
    const next = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (value && !(key === 'sort' && value === 'ending')) next.set(key, value)
    }
    // replace: tastarea in cautare nu umple istoricul browserului. Only when it differs: replacing the address with
    // the same one still made a new location, which re-rendered the whole app right after the page first showed.
    if (next.toString() !== window.location.search.replace(/^\?/, '')) setParams(next, { replace: true })
  }, [query, setParams])

  // Loads the first `count` pages again (new filters, a live bid, the 30 s refresh)
  const pagesRef = useRef(pages)
  pagesRef.current = pages
  const requestId = useRef(0)
  const load = useCallback(
    async (count = pagesRef.current) => {
      const id = ++requestId.current
      try {
        const responses = await Promise.all(Array.from({ length: count }, (_, page) => api(searchUrl(query, page))))
        if (id !== requestId.current) return // a newer request already answered
        // a transition: React renders the new list in small slices instead of one long task
        startTransition(() => {
          setResult({ ...responses[0], items: responses.flatMap((response) => response.items) })
          setError('')
        })
      } catch (err) {
        if (id === requestId.current) setError(err.message)
      }
    },
    [query],
  )
  const loadHero = useCallback(
    () =>
      api('/items/search?size=10&sort=ending')
        .then((data) => startTransition(() => setHeroItems(data.items)))
        .catch(() => {}),
    [],
  )

  // A live bid, the 30 s refresh: only the first page is asked again and merged in front of the rest, so a long
  // list (everything loaded with "Incarca mai multe") doesn't cost one request per page on every bid
  const refreshTop = useCallback(async () => {
    if (pagesRef.current <= 1) return load(1)
    const id = ++requestId.current
    try {
      const first = await api(searchUrl(query, 0))
      if (id !== requestId.current) return
      const top = new Set(first.items.map((item) => item.id))
      setResult((current) => ({
        ...first,
        items: [...first.items, ...(current?.items ?? []).slice(first.items.length).filter((item) => !top.has(item.id))],
      }))
    } catch {
      // the next event or refresh tries again
    }
  }, [load, query])

  // New filters: back to the first page, and the automatic loading stops
  const [loadAll, setLoadAll] = useState(false)
  useEffect(() => {
    setPages(1)
    setLoadAll(false)
    load(1)
  }, [load])

  const loadingRef = useRef(false)
  async function loadMore() {
    if (loadingRef.current) return
    loadingRef.current = true
    setLoadingMore(true)
    try {
      const next = await api(searchUrl(query, pagesRef.current))
      setResult((current) => ({ ...next, items: [...(current?.items ?? []), ...next.items] }))
      setPages(pagesRef.current + 1)
    } catch (err) {
      setError(err.message)
      setLoadAll(false)
    } finally {
      loadingRef.current = false
      setLoadingMore(false)
    }
  }

  // Cifrele din partea de sus (licitatii active, oferte, vanzari)
  const [stats, setStats] = useState(null)
  const loadStats = useCallback(
    () =>
      fetchStats().then((value) => value && startTransition(() => setStats(value))),
    [],
  )
  useEffect(() => {
    loadStats()
  }, [loadStats])

  // Live bid on an item whose county we know: a pulse on the map
  const [pulses, setPulses] = useState([])
  const itemsRef = useRef([])
  // The counters at the top follow bids and closings, at most every 5 s (/api/stats is also cached on the server)
  const refreshStats = useMemo(() => throttle(() => loadStats(), 5000), [loadStats])
  useAuctionEvents((event) => {
    if (!isItemChange(event)) return
    // The lists change in place: a bid or a Dutch price drop sets the price (and the end time an anti-sniping bid
    // moved), a closed or deleted auction leaves them. Asking for the first 50 listings again on every bid cost each
    // open home page ~25 KB of the free database's monthly transfer per bid; new listings come with the minute refresh.
    startTransition(() => {
      setResult((current) => {
        const items = changeListings(current?.items, event)
        if (items === current?.items) return current
        return { ...current, items, total: Math.max(0, current.total - (current.items.length - items.length)) }
      })
      setHeroItems((current) => changeListings(current, event))
    })
    if (event.type !== 'update' && pageWatched()) refreshStats()
    if (event.type !== 'bid') return
    const item = itemsRef.current.find((candidate) => candidate.id === event.itemId)
    if (!item?.county) return
    const pulse = { id: `${event.itemId}-${Date.now()}`, county: item.county }
    setPulses((current) => [...current.slice(-4), pulse])
    setTimeout(() => setPulses((current) => current.filter((p) => p.id !== pulse.id)), 3400)
  })

  // First load + a refresh every minute for new listings, only while someone looks at the page (pollVisible.js): a
  // home page left open in a background tab, or on a screen nobody touches, used to ask for its lists all night.
  // Coming back refreshes at once.
  useEffect(() => {
    loadHero()
    return pollWhileVisible(() => {
      refreshTop()
      loadHero()
    }, 60000)
  }, [refreshTop, loadHero])

  const items = result?.items ?? null
  itemsRef.current = [...(items ?? []), ...(heroItems ?? [])]
  const visible = items ?? []
  const total = result?.total ?? 0
  const term = search.trim()
  const chosenValues = (d) => (filters[`a.${d.key}`] ? filters[`a.${d.key}`].split(',') : [])
  const hasAttributeFilters = Boolean(sub) && Object.entries(filters).some(([key, value]) => key.startsWith('a.') && value)
  const hasFilters = Boolean(category || term || minPrice || maxPrice || county || type || hasAttributeFilters)

  return (
    <div>
      <section data-motion className="stay-dark relative overflow-hidden rounded-3xl bg-slate-950 ring-1 ring-white/10 px-6 py-10 text-white shadow-2xl shadow-indigo-950/20 sm:px-10 sm:py-12">
        {/* Auction room: drifting aurora, a spotlight that follows the mouse, the fine grid */}
        <RoomBackdrop />

        <div
          className="relative grid gap-10 lg:grid-cols-[1.05fr_1fr] lg:items-center"
        >
          {/* rises without fading in: the headline is the page's largest paint (LCP) and must show at once */}
          <div className="min-w-0 animate-rise-in">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100 ring-1 ring-white/15">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              {stats ? t('{n} licitatii active chiar acum', { n: stats.activeItems }) : t('Se conecteaza la licitatii...')}
              {stats?.online > 1 && <span className="text-indigo-200">· {t('{n} oameni pe site', { n: stats.online })}</span>}
            </span>
            <h1 className="mt-5 text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
              {t('Liciteaza')} <span className="text-gradient">{t('in timp real')}</span>
              {/* the second half always starts its own line (owner 2026-12-20), on phones too */}
              <br /> {t('Castiga ce iti place')}
            </h1>
            <p className="mt-4 max-w-xl text-indigo-100/80">
              {t('Ofertele apar instant pe ecranul tuturor. Cronometru live, prelungire automata in ultimele minute si optiunea „Cumpara acum” pentru cei grabiti')}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/sell"
                {...magnetic}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow-lg transition hover:shadow-xl"
              >
                + {t('Vinde un obiect')}
              </Link>
              <a
                href="#licitatii"
                className="inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/10"
              >
                {t('Exploreaza licitatiile')} ↓
              </a>
            </div>

            {/* the sales totals only for admins (owner, 2026-12-20); the other two keep their size and place */}
            <dl className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_1fr_1.5fr]">
              <HeroStat label={t('Licitatii active')} value={stats?.activeItems} />
              <HeroStat label={t('Oferte plasate')} value={stats?.bids} />
              {admin && <HeroStat label={t('Obiecte vandute')} value={stats?.soldItems} />}
              {admin && <HeroStat label={t('Valoare vanduta')} value={stats?.soldValue} format={formatMoneyShort} />}
            </dl>
          </div>

          <div className="min-w-0 animate-fade-up [animation-delay:150ms]">
            <Hero3D items={heroItems} />
          </div>
        </div>
      </section>

      <LiveNowBanner />
      <CampaignBanner />
      <MarketPulse />

      <FeaturedAuction />

      <Recommendations />

      <CountySection counties={counties} selected={county} pulses={pulses} onSelect={pickCounty} />

      {/* Filters: one highlighted panel (search, categories, auction type, price, sorting) */}
      <section
        id="licitatii"
        className="relative z-10 mt-10 scroll-mt-24 rounded-3xl bg-white/90 p-4 shadow-xl ring-1 shadow-indigo-500/10 ring-indigo-200/70 backdrop-blur sm:p-6"
      >
        {/* no overflow-hidden on the section: the Categorii / Tip licitatie menus open below it */}
        <div className="pointer-events-none absolute inset-x-6 top-0 h-1 rounded-b-full bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 sm:text-xl">
            <Icon name="filter" size={24} /> {t('Gaseste ce cauti')}
          </h2>
          {items && (
            <div className="flex items-center gap-3 text-sm">
              <span className="rounded-full bg-indigo-50 px-3 py-1 font-semibold text-indigo-700 ring-1 ring-indigo-200">
                {total} {t(total === 1 ? 'rezultat' : 'rezultate')}
              </span>
              {hasFilters && (
                <button onClick={clearFilters} className="font-semibold text-indigo-600 hover:text-indigo-500">
                  {t('Sterge filtrele')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Search */}
        <label className="relative mt-4 block">
          <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2">
            <Icon name="search" size={22} />
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setFilter('q', e.target.value)}
            placeholder={t('Cauta un obiect...')}
            className="block w-full rounded-2xl border-0 bg-white py-3.5 pr-4 pl-12 text-base text-slate-900 shadow-inner ring-2 ring-indigo-100 transition placeholder:text-slate-400 focus:ring-indigo-500 focus:outline-none"
          />
        </label>
        <AiSearch
          onApply={(found) =>
            setFilters((current) => ({
              cat: found.cat ?? '',
              sub: '',
              q: found.q ?? '',
              min: found.min != null ? String(found.min) : '',
              max: found.max != null ? String(found.max) : '',
              county: found.county ?? '',
              type: found.type ?? '',
              sort: found.sort ?? current.sort,
            }))
          }
        />

        {/* Categories (menu with groups and subcategories) and auction types (several at once); "Toate" by default */}
        <div className="mt-5 grid gap-4">
          <div className="flex flex-wrap gap-2">
            <CategoryMenuButton
              tree={tree}
              categories={categories}
              cat={category}
              sub={sub}
              counts={result?.categoryCounts}
              subCounts={result?.subcategoryCounts}
              onPick={pickPlace}
              label={place ? (place.leaf ?? place.group).name : category ? t(categories.find((c) => c.code === category)?.label ?? category) : `${t('Toate')} (${result?.allCategories ?? 0})`}
            />
            <MultiChoiceButton title="Tip licitatie" options={TYPES} value={types} onChange={(keys) => setFilter('type', keys.join(','))} t={t} />
            {/* Characteristics of the chosen group / subcategory (brand, memory, year...), with listing counts */}
            {definitions.map((d) => {
              if (d.kind !== 'NUMBER') {
                const options = attributeOptions(d, chosenValues(d), result?.attributeCounts?.[d.key] ?? {})
                if (options.length === 0) return null // no listing has it yet
                return (
                  <MultiChoiceButton key={d.key} title={d.label} options={options} value={chosenValues(d)} onChange={(values) => setFilter(`a.${d.key}`, values.join(','))} />
                )
              }
              return (
                <RangeButton
                  key={d.key}
                  title={d.label}
                  unit={d.unit}
                  min={filters[`a.${d.key}.min`] ?? ''}
                  max={filters[`a.${d.key}.max`] ?? ''}
                  onChange={(min, max) => setFilters((current) => ({ ...current, [`a.${d.key}.min`]: min, [`a.${d.key}.max`]: max }))}
                />
              )
            })}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-[12rem_9rem_9rem_14rem]">
            <div className="col-span-2 sm:col-span-1">
              <Select value={county} onChange={(e) => setFilter('county', e.target.value)} aria-label={t('Judet')}>
                <option value="">{t('Toate judetele')}</option>
                {counties.map((c) => (
                  <option key={c.county} value={c.county}>
                    {c.county} ({c.items})
                  </option>
                ))}
              </Select>
            </div>
            <Input type="number" min="0" placeholder={t('Pret minim')} value={minPrice} onChange={(e) => setFilter('min', e.target.value)} />
            <Input type="number" min="0" placeholder={t('Pret maxim')} value={maxPrice} onChange={(e) => setFilter('max', e.target.value)} />
            <div className="col-span-2 sm:col-span-1">
              <Select value={sort} onChange={(e) => setFilter('sort', e.target.value)} aria-label={t('Sortare')}>
                {Object.entries(SORTS).map(([key, s]) => (
                  <option key={key} value={key}>
                    {t(s.label)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>

        {/* Active filters as removable pills */}
        {hasFilters && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
            {category && (
              <FilterPill onRemove={() => pickPlace('', '')}>{t(categories.find((c) => c.code === category)?.label ?? category)}</FilterPill>
            )}
            {place && <FilterPill onRemove={() => pickPlace(category, '')}>{(place.leaf ?? place.group).name}</FilterPill>}
            {definitions.flatMap((d) => {
              if (d.kind !== 'NUMBER') {
                return chosenValues(d).map((value) => (
                  <FilterPill key={`${d.key}=${value}`} onRemove={() => setFilter(`a.${d.key}`, chosenValues(d).filter((v) => v !== value).join(','))}>
                    {d.label}: {attributeText(d, value)}
                  </FilterPill>
                ))
              }
              const from = filters[`a.${d.key}.min`]
              const to = filters[`a.${d.key}.max`]
              return from || to
                ? [
                    <FilterPill key={d.key} onRemove={() => setFilters((current) => ({ ...current, [`a.${d.key}.min`]: '', [`a.${d.key}.max`]: '' }))}>
                      {d.label}: {from || '…'} - {to || '…'}
                      {d.unit ? ` ${d.unit}` : ''}
                    </FilterPill>,
                  ]
                : []
            })}
            {term && <FilterPill onRemove={() => setFilter('q', '')}>„{search.trim()}”</FilterPill>}
            {types.map((key) => (
              <FilterPill key={key} onRemove={() => setFilter('type', types.filter((k) => k !== key).join(','))}>
                {t(TYPES.find(([k]) => k === key)?.[1] ?? key)}
              </FilterPill>
            ))}
            {minPrice && <FilterPill onRemove={() => setFilter('min', '')}>{t('de la')} {minPrice} RON</FilterPill>}
            {maxPrice && <FilterPill onRemove={() => setFilter('max', '')}>{t('pana la')} {maxPrice} RON</FilterPill>}
            {county && <FilterPill onRemove={() => setFilter('county', '')}>{t('jud.')} {county}</FilterPill>}
            <SaveSearchButton filters={{ ...filters, sort: sort === 'ending' ? '' : sort }} className="ml-auto" />
          </div>
        )}
      </section>

      <div className="mt-4">
        <Alert>{error}</Alert>
        <SearchHint result={result} onPick={(q) => setFilter('q', q)} />
        {items === null && !error && (
          <div className="grid grid-cols-2 gap-x-2.5 gap-y-4 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {/* on a phone the list starts screens below the top: two placeholders are enough there */}
            {Array.from({ length: phone ? 2 : 10 }, (_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        )}

        {items && visible.length === 0 && (
          <EmptyState title={t(hasFilters ? 'Niciun obiect nu se potriveste filtrelor' : 'Nu exista licitatii active')}>
            {!hasFilters && (
              <Link to="/sell" className="font-semibold text-indigo-600 hover:text-indigo-500">
                {t('Pune primul obiect la licitatie')}
              </Link>
            )}
          </EmptyState>
        )}

        <ItemGrid items={items} />

        {/* "Incarca mai multe" once, then the rest keeps loading by itself, 50 at a time while you scroll, until
            every listing is shown (owner, 2026-12-12) */}
        {items && visible.length < total && (
          <div className="mt-8 flex flex-col items-center gap-2">
            {loadAll ? (
              <LoadWhenSeen key={visible.length} onSeen={loadMore} />
            ) : (
              <Button variant="secondary" loading={loadingMore} onClick={() => (setLoadAll(true), loadMore())}>
                {t('Incarca mai multe')}
              </Button>
            )}
            <p className="text-xs text-slate-500">{t('{shown} din {total}', { shown: visible.length, total })}</p>
          </div>
        )}
      </div>

      {/* At the very bottom: built only when you get near it (about its height meanwhile) */}
      <WhenNear className="mt-16 h-[58rem] sm:h-[48rem] lg:h-[41rem]">
        <HowItWorks />
      </WhenNear>
      <ActivityToasts />
    </div>
  )
}

// Map of Romania: auctions per county; a click filters the list below. The map's chunk (~50 kB of county outlines)
// is fetched only once the section comes near the screen: on a phone it sits a few screens down, and loading it with
// the page took bandwidth and main-thread time from what is on screen. The placeholder has about the map's size and
// no shimmer (an endless background animation would make the browser draw a frame on every refresh).
const CountySection = memo(function CountySection({ counties, selected, pulses, onSelect }) {
  const t = useT()
  const [ref, near] = useNear()
  const placeholder = (
    <div className="grid gap-6 lg:grid-cols-[1fr_17rem] lg:items-center">
      <div className="aspect-[613/433] rounded-2xl bg-slate-100" />
      <div className="h-48 rounded-2xl bg-slate-100" />
    </div>
  )
  return (
    <section ref={ref} className="mt-10 defer-render overflow-hidden rounded-3xl bg-white/85 p-5 shadow-xl ring-1 shadow-indigo-500/5 ring-slate-200/80 backdrop-blur sm:p-7">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 sm:text-xl">
            <Icon name="pin" size={24} /> {t('Licitatii in toata tara')}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">{t('Culoarea arata cate licitatii sunt in fiecare judet. Punctele verzi sunt oferte live.')}</p>
        </div>
      </div>
      {near ? (
        <Suspense fallback={placeholder}>
          <CountyMap counties={counties} selected={selected} pulses={pulses} onSelect={onSelect} />
        </Suspense>
      ) : (
        placeholder
      )}
    </section>
  )
})

// Whole lei, and a short form for big sums, so the value always fits its tile
const compactMoney = new Intl.NumberFormat('ro-RO', { notation: 'compact', maximumFractionDigits: 1 })
const formatMoneyShort = (n) => (n < 100000 ? `${Math.round(n).toLocaleString('ro-RO')} RON` : `${compactMoney.format(n)} RON`)

// O cifra din partea de sus a paginii; numarul "urca" animat pana la valoarea reala
// The listing grid, memoized: typing in the filters re-renders the home page on every key, and 50 cards (photos,
// countdowns, buttons) re-rendering each time made a slow phone lag behind the typing by about a second
const ItemGrid = memo(function ItemGrid({ items }) {
  return (
    <div className="grid grid-cols-2 gap-x-2.5 gap-y-4 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {(items ?? []).map((item, index) => (
        <ItemCard key={item.id} item={item} index={index % PAGE_SIZE} />
      ))}
    </div>
  )
})

// No backdrop-blur here: on the dark hero it showed nothing, and inside the phone scroller (narrow windows too)
// Chrome redrew its edges as flashing light lines whenever the dot grid behind repainted (owner 2026-12-21)
function HeroStat({ label, value, format }) {
  return (
    <div className="rounded-2xl bg-white/[0.06] px-4 py-3 ring-1 ring-white/10">
      <dd className="text-lg font-bold tracking-tight whitespace-nowrap sm:text-xl">
        {value == null ? <span className="text-white/40">—</span> : <CountUp value={value} format={format} />}
      </dd>
      <dt className="mt-0.5 text-xs text-indigo-200/70">{label}</dt>
    </div>
  )
}

// An applied filter; the x removes just that one
function FilterPill({ children, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 py-1 pr-1 pl-3 text-sm font-medium text-indigo-700 ring-1 ring-indigo-200">
      {children}
      <button
        onClick={onRemove}
        aria-label="Sterge filtrul"
        className="grid h-5 w-5 place-items-center rounded-full text-indigo-500 transition hover:bg-indigo-100 hover:text-indigo-800"
      >
        ×
      </button>
    </span>
  )
}

// Calls onSeen whenever it comes near the screen (a page ahead), so the list grows while you scroll; works with
// the phone app shell too (IntersectionObserver looks at what is on screen, whichever box scrolls)
function LoadWhenSeen({ onSeen }) {
  const ref = useRef(null)
  const latest = useRef(onSeen)
  latest.current = onSeen
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => entries[0].isIntersecting && latest.current(), { rootMargin: '1200px 0px' })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={ref} className="flex items-center gap-2 text-sm text-slate-500" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-500" /> Se incarca...
    </div>
  )
}
