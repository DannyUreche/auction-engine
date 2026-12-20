import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, formatPrice } from '../api.js'
import { useAuth } from '../auth.jsx'
import { attributeText, findCategory, groupCount, locateSubcategory, useAttributes, useCategories, useCategoryTree } from '../categories.js'
import { CategoryMegaMenu, CategoryTrail, useDismiss } from '../components/CategoryMenu.jsx'
import { COUNTIES } from '../counties.js'
import { convert, formatAmount, parseAmount, useFx } from '../fx.js'
import { detectCountry, marketOf } from '../markets.js'
import { useKeepInView } from '../keepInView.js'
import ItemCard from '../components/ItemCard.jsx'
import ItemImage from '../components/ItemImage.jsx'
import ActionDots from '../components/ActionDots.jsx'
import { CategoryIcon, Icon } from '../components/icons.jsx'
import { EmptyState } from '../components/ui.jsx'
import Countdown from '../components/Countdown.jsx'
import SaveSearchButton from '../components/SaveSearchButton.jsx'
import SearchHint from '../components/SearchHint.jsx'
import SearchSuggestions from '../components/SearchSuggestions.jsx'
import { clearHistory, forgetSearch, loadHistory, rememberSearch } from '../searchHistory.js'

const PAGE_SIZE = 24
const SORTS = [
  ['newest', 'Dupa data (Noi)'],
  ['oldest', 'Dupa data (Vechi)'],
  ['price-asc', 'Pret (Crescator)'],
  ['price-desc', 'Pret (Descrescator)'],
  ['ending', 'Se termina curand'],
]
const TYPES = [
  ['buy', 'Cu Cumpara acum'],
  ['dutch', 'Licitatii olandeze'],
  ['today', 'Se termina azi'],
  ['soon', 'Incep curand'],
]
const EMPTY = { q: '', cat: '', sub: '', min: '', max: '', type: '', county: '', sort: 'newest', view: 'grid', cur: '' }

// /cauta: marketplace-style search - categories menu and search bar on top, list / grid, sorting and the
// currency of the prices above the results, and the filters always on the right ("Filtrat dupa" chips, price
// range in the chosen currency, category -> group -> subcategory, auction types (several at once), county, and the
// characteristics of the chosen group / subcategory: a.<key>=v1,v2 for lists, a.<key>.min / .max for numbers). Prices are stored in RON; the page converts the price range
// to RON for the server and shows "≈" amounts in the chosen currency (rates from /api/fx). The filters live in the URL.
// Below lg the filters come first, folded, and the listings (newest first) right after them (owner 2026-12-20: on a
// phone the listings were above the filters, so a county picked at the bottom changed nothing in sight).
export default function Search() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const categories = useCategories()
  const tree = useCategoryTree()
  const fx = useFx()
  const home = marketOf(user?.country ?? detectCountry()).currency
  const [filters, setFilters] = useState(() => ({ ...EMPTY, ...Object.fromEntries(params) }))
  const definitions = useAttributes(filters.sub || null)
  const [draft, setDraft] = useState(filters.q)
  const [history, setHistory] = useState(() => loadHistory())
  const [result, setResult] = useState(null)
  const [items, setItems] = useState([])
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(false)
  const cur = filters.cur || home

  // RON-based source for the conversions: BNR, else the ECB (it has RON too)
  const rates = useMemo(() => fx?.sources?.find((s) => s.id === 'bnr') ?? fx?.sources?.find((s) => s.id === 'ecb'), [fx])
  const toRon = (amount) => (cur === 'RON' ? amount : convert(rates, amount, cur, 'RON'))
  const fromRon = (amount) => (cur === 'RON' ? null : convert(rates, Number(amount), 'RON', cur))

  // the URL follows the filters (replace: typing doesn't fill the history)
  useEffect(() => {
    const next = Object.fromEntries(Object.entries(filters).filter(([key, value]) => value && value !== EMPTY[key]))
    setParams(next, { replace: true })
  }, [filters, setParams])

  // 300 ms after the last key, the typed text becomes the search
  useEffect(() => {
    const id = setTimeout(() => setFilters((f) => (f.q === draft ? f : { ...f, q: draft })), 300)
    return () => clearTimeout(id)
  }, [draft])

  const query = useMemo(() => {
    const p = new URLSearchParams({ size: PAGE_SIZE, sort: filters.sort })
    if (filters.q.trim()) p.set('q', filters.q.trim())
    if (filters.cat) p.set('cat', filters.cat)
    if (filters.sub) {
      p.set('sub', filters.sub)
      for (const [key, value] of Object.entries(filters)) if (key.startsWith('a.') && value) p.set(key, value)
    }
    if (filters.type) p.set('type', filters.type)
    if (filters.county) p.set('county', filters.county)
    const min = parseAmount(filters.min)
    const max = parseAmount(filters.max)
    if (min != null && toRon(min) != null) p.set('min', Math.floor(toRon(min)))
    if (max != null && toRon(max) != null) p.set('max', Math.ceil(toRon(max)))
    return p.toString()
  }, [filters, rates, cur]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true
    setLoading(true)
    api(`/items/search?${query}&page=0`, { auth: false })
      .then((data) => {
        if (!alive) return
        setResult(data)
        setItems(data.items)
        setPage(0)
      })
      .catch(() => alive && setResult({ items: [], total: 0, totalPages: 0, categoryCounts: {} }))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [query])

  // the filters may change while the next page loads: its items belong to the old search then
  const currentQuery = useRef(query)
  useEffect(() => {
    currentQuery.current = query
  }, [query])
  async function more() {
    const asked = query
    setLoading(true)
    try {
      const data = await api(`/items/search?${asked}&page=${page + 1}`, { auth: false })
      if (currentQuery.current !== asked) return
      setItems((list) => [...list, ...data.items])
      setPage(page + 1)
    } finally {
      if (currentQuery.current === asked) setLoading(false)
    }
  }

  const set = (patch) => setFilters((f) => ({ ...f, ...patch }))
  // the search field's list: a recent search or a saved one (all its filters) replaces the current search
  const remember = (q) => setHistory(rememberSearch(q))
  const suggestions = {
    history,
    onRemember: remember,
    onPickQuery: (q) => {
      setDraft(q)
      set({ q })
      remember(q)
    },
    onPickSaved: (saved) => {
      setFilters({ ...EMPTY, ...saved })
      setDraft(saved.q ?? '')
      if (saved.q) remember(saved.q)
    },
    onForget: (q) => setHistory(forgetSearch(q)),
    onClearHistory: () => setHistory(clearHistory()),
  }
  // another category / subcategory: its characteristics differ, so their filters go
  const pickCategory = (cat, sub = '') =>
    setFilters((f) => ({ ...Object.fromEntries(Object.entries(f).filter(([key]) => !key.startsWith('a.'))), cat, sub }))
  const place = locateSubcategory(tree, filters.sub)
  const types = filters.type ? filters.type.split(',') : []
  const chips = [
    filters.q && { label: `„${filters.q}”`, clear: () => (setDraft(''), set({ q: '' })) },
    filters.cat && { label: findCategory(categories, filters.cat).label, clear: () => set({ cat: '', sub: '' }) },
    place && { label: (place.leaf ?? place.group).name, clear: () => pickCategory(filters.cat) },
    ...definitions.flatMap((d) => {
      if (d.kind === 'SELECT') {
        const chosen = filters[`a.${d.key}`] ? filters[`a.${d.key}`].split(',') : []
        return chosen.map((value) => ({
          label: `${d.label}: ${value}`,
          clear: () => set({ [`a.${d.key}`]: chosen.filter((v) => v !== value).join(',') }),
        }))
      }
      const from = filters[`a.${d.key}.min`]
      const to = filters[`a.${d.key}.max`]
      return from || to
        ? [{ label: `${d.label}: ${from || '…'} - ${to || '…'}${d.unit ? ` ${d.unit}` : ''}`, clear: () => set({ [`a.${d.key}.min`]: '', [`a.${d.key}.max`]: '' }) }]
        : []
    }),
    (filters.min || filters.max) && {
      label: `${filters.min || '0'} - ${filters.max || '∞'} ${cur}`,
      clear: () => set({ min: '', max: '' }),
    },
    ...types.map((type) => ({
      label: TYPES.find(([key]) => key === type)?.[1] ?? type,
      clear: () => set({ type: types.filter((t) => t !== type).join(',') }),
    })),
    filters.county && { label: `jud. ${filters.county}`, clear: () => set({ county: '' }) },
  ].filter(Boolean)
  const priceNote = (item) => {
    const value = fromRon(item.currentPrice)
    return value == null ? null : `≈ ${formatAmount(value, cur)} ${cur}`
  }

  return (
    <div className="space-y-6">
      <SearchBar
        categories={categories}
        tree={tree}
        category={filters.cat}
        sub={filters.sub}
        counts={result?.categoryCounts}
        subCounts={result?.subcategoryCounts}
        onCategory={pickCategory}
        draft={draft}
        onDraft={setDraft}
        onSubmit={() => {
          set({ q: draft })
          remember(draft)
        }}
        suggestions={suggestions}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-4">
          {filters.cat && <CategoryTrail place={place} category={findCategory(categories, filters.cat)} onPick={pickCategory} />}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1" role="group" aria-label="Afisare">
              {[
                ['list', 'Lista', 'columns'],
                ['grid', 'Grila', 'image'],
              ].map(([view, label, icon]) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => set({ view })}
                  aria-pressed={filters.view === view}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                    filters.view === view ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon name={icon} size={16} mono /> {label}
                </button>
              ))}
              <span className="ml-2 text-sm text-slate-600">{result ? `${result.total} rezultate` : ''}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* the prices are typed in the chosen currency: a saved search keeps it */}
              <SaveSearchButton filters={{ ...filters, cur: (filters.min || filters.max) && cur !== 'RON' ? cur : '' }} />
              <Dropdown
                label={SORTS.find(([key]) => key === filters.sort)?.[1] ?? 'Sortare'}
                icon="chart"
                options={SORTS}
                value={filters.sort}
                onChange={(sort) => set({ sort })}
                ariaLabel="Sortare"
              />
              <CurrencyPicker home={home} value={cur} rates={rates} onChange={(c) => set({ cur: c === home ? '' : c })} />
            </div>
          </div>

          <SearchHint result={result} onPick={(q) => (setDraft(q), set({ q }))} />
          {result && items.length === 0 && !loading ? (
            <EmptyState title="Niciun rezultat">Incearca alte cuvinte sau scoate cateva filtre din dreapta.</EmptyState>
          ) : filters.view === 'list' ? (
            <div className="space-y-2">
              {items.map((item) => (
                <ListRow key={item.id} item={item} note={priceNote(item)} />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-4 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
              {items.map((item, index) => (
                <ItemCard key={item.id} item={item} index={index} priceNote={priceNote(item)} />
              ))}
            </div>
          )}
          {result && page + 1 < result.totalPages && (
            <div className="text-center">
              <button
                type="button"
                onClick={more}
                disabled={loading}
                className="rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-indigo-700 shadow-sm ring-1 ring-slate-300 hover:ring-indigo-400 disabled:opacity-60"
              >
                {loading ? 'Se incarca...' : 'Incarca mai multe'}
              </button>
            </div>
          )}
        </div>

        <FilterPanel
          chips={chips}
          onReset={() => {
            setDraft('')
            setFilters({ ...EMPTY, view: filters.view, sort: filters.sort, cur: filters.cur })
          }}
          filters={filters}
          set={set}
          cur={cur}
          categories={categories}
          tree={tree}
          place={place}
          pickCategory={pickCategory}
          types={types}
          definitions={definitions}
          attributeCounts={result?.attributeCounts ?? {}}
          counts={result?.categoryCounts ?? {}}
          subCounts={result?.subcategoryCounts ?? {}}
        />
      </div>
    </div>
  )
}

// "Toate categoriile" + the search field, as one dark bar on top of the page
function SearchBar({ categories, tree, category, sub, counts, subCounts, onCategory, draft, onDraft, onSubmit, suggestions }) {
  const [open, setOpen] = useState(false)
  const holder = useRef(null)
  useDismiss(open, setOpen, holder)
  // the saved + recent searches list, open while the field has focus
  const [suggest, setSuggest] = useState(false)
  const field = useRef(null)
  useDismiss(suggest, setSuggest, field)
  const typed = draft.trim().toLowerCase()
  const recent = suggestions.history.filter((q) => !typed || (q.toLowerCase().includes(typed) && q.toLowerCase() !== typed))
  const close = () => setSuggest(false)
  const place = locateSubcategory(tree, sub)

  return (
    <section className="stay-dark relative z-10 rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-950 p-4 shadow-xl sm:p-5">
      <h1 className="sr-only">Cauta licitatii</h1>
      <div ref={holder} className="relative flex flex-col gap-3 md:flex-row">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-white/10 px-4 py-3 font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/15"
        >
          <span aria-hidden="true" className="grid grid-cols-3 gap-0.5">
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className="h-1 w-1 rounded-full bg-white" />
            ))}
          </span>
          {place ? (place.leaf ?? place.group).name : category ? findCategory(categories, category).label : 'Toate categoriile'}
        </button>
        <div ref={field} className="relative min-w-0 flex-1">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit()
            close()
          }}
          className="flex min-w-0 flex-1 items-center rounded-2xl bg-white/10 ring-1 ring-white/15 focus-within:ring-2 focus-within:ring-indigo-400"
        >
          <span className="pl-4 text-slate-300" aria-hidden="true">
            <Icon name="search" size={18} mono />
          </span>
          <input
            type="search"
            value={draft}
            onChange={(event) => onDraft(event.target.value)}
            placeholder="Cauta in licitatii"
            aria-label="Cauta in licitatii"
            onFocus={() => setSuggest(true)}
            onBlur={() => suggestions.onRemember(draft)}
            autoFocus
            className="min-w-0 flex-1 bg-transparent px-3 py-3 text-white placeholder:text-slate-300 focus:outline-none"
          />
          <button type="submit" className="px-4 py-3 font-semibold text-indigo-300 hover:text-white">
            Cauta
          </button>
        </form>
        {suggest && (
          <SearchSuggestions
            history={recent}
            categories={categories}
            tree={tree}
            onPickQuery={(q) => (suggestions.onPickQuery(q), close())}
            onPickSaved={(filters) => (suggestions.onPickSaved(filters), close())}
            onForget={suggestions.onForget}
            onClearHistory={suggestions.onClearHistory}
          />
        )}
        </div>
        <Link
          to="/sell"
          className="flex shrink-0 items-center justify-center rounded-2xl bg-indigo-500 px-5 py-3 font-semibold text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-400"
        >
          Vinde un obiect
        </Link>

        {open && (
          <div className="absolute top-full left-0 z-30 mt-2 w-full max-w-5xl">
            <CategoryMegaMenu
              tree={tree}
              categories={categories}
              cat={category}
              sub={sub}
              counts={counts}
              subCounts={subCounts}
              onPick={onCategory}
              onClose={() => setOpen(false)}
            />
          </div>
        )}
      </div>
    </section>
  )
}

// A compact menu button: the chosen option, a list underneath
function Dropdown({ label, icon, options, value, onChange, ariaLabel }) {
  const [open, setOpen] = useState(false)
  const holder = useRef(null)
  const menu = useRef(null)
  useKeepInView(menu, open)
  useEffect(() => {
    if (!open) return
    const outside = (event) => !holder.current?.contains(event.target) && setOpen(false)
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  return (
    <div ref={holder} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${ariaLabel}: ${label}`}
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-indigo-700 hover:bg-white/70"
      >
        <Icon name={icon} size={16} mono /> {label} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <ul ref={menu} role="listbox" aria-label={ariaLabel} className="absolute right-0 z-30 mt-1 w-56 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl bg-white py-1 shadow-xl ring-1 ring-slate-200">
          {options.map(([key, text]) => (
            <li key={key}>
              <button
                type="button"
                role="option"
                aria-selected={key === value}
                onClick={() => {
                  onChange(key)
                  setOpen(false)
                }}
                className={`w-full px-4 py-2 text-left text-sm hover:bg-indigo-50 ${key === value ? 'font-semibold text-indigo-700' : 'text-slate-700'}`}
              >
                {text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// The currency of the prices: the user's own, EUR and USD on top, any other one by typing its code or name
function CurrencyPicker({ home, value, rates, onChange }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const holder = useRef(null)
  const menu = useRef(null)
  useKeepInView(menu, open)
  useEffect(() => {
    if (!open) return
    const outside = (event) => !holder.current?.contains(event.target) && setOpen(false)
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  const main = [...new Set([home, 'EUR', 'USD', 'RON'])]
  const all = Object.keys(rates?.rates ?? {}).sort()
  const names = useMemo(() => {
    try {
      const display = new Intl.DisplayNames(['ro'], { type: 'currency' })
      return Object.fromEntries(all.map((code) => [code, display.of(code)]))
    } catch {
      return {}
    }
  }, [all.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const q = query.trim().toLowerCase()
  const found = q ? all.filter((code) => !main.includes(code) && (code.toLowerCase().includes(q) || names[code]?.toLowerCase().includes(q))).slice(0, 8) : []
  const pick = (code) => {
    onChange(code)
    setOpen(false)
    setQuery('')
  }
  return (
    <div ref={holder} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Moneda preturilor: ${value}`}
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-indigo-700 hover:bg-white/70"
      >
        <Icon name="coins" size={16} mono /> {value} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div ref={menu} className="absolute right-0 z-30 mt-1 w-64 max-w-[calc(100vw-1rem)] rounded-xl bg-white p-2 shadow-xl ring-1 ring-slate-200">
          {main
            .filter((code) => code === 'RON' || all.includes(code) || code === home)
            .map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => pick(code)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-indigo-50 ${code === value ? 'font-semibold text-indigo-700' : 'text-slate-700'}`}
              >
                <span>{code}</span>
                <span className="text-xs text-slate-500">{code === home ? 'moneda ta' : names[code]}</span>
              </button>
            ))}
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Alta moneda: scrie codul sau numele"
            aria-label="Cauta o moneda"
            className="mt-2 w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
          />
          {found.map((code) => (
            <button key={code} type="button" onClick={() => pick(code)} className="flex w-full justify-between rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-indigo-50">
              <span className="font-semibold">{code}</span>
              <span className="truncate pl-2 text-xs text-slate-500">{names[code]}</span>
            </button>
          ))}
          {q && found.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">Nicio moneda gasita</p>}
        </div>
      )}
    </div>
  )
}

// Right column: what is filtered (removable chips) and the filters themselves; sticky while the results scroll
function FilterPanel({ chips, onReset, filters, set, cur, categories, tree, place, pickCategory, types, definitions, attributeCounts, counts, subCounts }) {
  const branch = tree.find((c) => c.code === filters.cat)
  const openGroup = place?.group
  return (
    <aside className="space-y-4 max-lg:order-first lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto" aria-label="Filtre">
      <div className={`rounded-2xl bg-white/85 p-4 shadow-sm ring-1 ring-slate-200/80 ${chips.length === 0 ? 'max-lg:hidden' : ''}`}>
        <p className="font-semibold text-slate-900">Filtrat dupa:</p>
        {chips.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Niciun filtru inca</p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {chips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={chip.clear}
                aria-label={`${chip.label} - scoate filtrul`}
                className="flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1 text-sm font-semibold text-white hover:bg-indigo-500"
              >
                {chip.label} <span aria-hidden="true">×</span>
              </button>
            ))}
            <button type="button" onClick={onReset} className="flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-200">
              Reseteaza toate <span aria-hidden="true">×</span>
            </button>
          </div>
        )}
      </div>

      <Section title="Pret" active={Boolean(filters.min || filters.max)}>
        <div className="grid grid-cols-2 gap-2">
          <input
            value={filters.min}
            onChange={(event) => set({ min: event.target.value })}
            inputMode="decimal"
            placeholder="de la"
            aria-label={`Pret minim in ${cur}`}
            className="rounded-xl border-0 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
          />
          <input
            value={filters.max}
            onChange={(event) => set({ max: event.target.value })}
            inputMode="decimal"
            placeholder="pana la"
            aria-label={`Pret maxim in ${cur}`}
            className="rounded-xl border-0 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
          />
        </div>
        <p className="mt-1.5 text-xs text-slate-600">in {cur}</p>
      </Section>

      <Section title="Categorie" active={Boolean(filters.cat)}>
        {branch ? (
          <div className="space-y-1">
            <button type="button" onClick={() => pickCategory('')} className="px-1 py-1 text-sm font-semibold text-indigo-700 hover:underline">
              ‹ Toate categoriile
            </button>
            <button
              type="button"
              onClick={() => pickCategory(branch.code)}
              aria-current={!filters.sub ? 'true' : undefined}
              className={`flex w-full items-center gap-2.5 rounded-lg px-1 py-1 text-left text-sm hover:bg-slate-50 ${!filters.sub ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'}`}
            >
              <CategoryIcon category={findCategory(categories, branch.code)} size={16} />
              <span className="flex-1">{branch.label}</span>
              <span className="text-xs text-slate-500">{counts[branch.code] ?? 0}</span>
            </button>
            <ul className="ml-3 space-y-0.5 border-l border-slate-200 pl-2">
              {branch.groups.map((group) => (
                <li key={group.slug}>
                  <button
                    type="button"
                    onClick={() => pickCategory(branch.code, group.slug)}
                    aria-current={filters.sub === group.slug ? 'true' : undefined}
                    className={`flex w-full items-center rounded-lg px-1 py-1 text-left text-sm hover:bg-slate-50 ${filters.sub === group.slug ? 'font-bold text-indigo-700' : 'text-slate-700'}`}
                  >
                    <span className="flex-1">{group.name}</span>
                    <span className="text-xs text-slate-500">{groupCount(group, subCounts)}</span>
                  </button>
                  {openGroup?.slug === group.slug && (
                    <ul className="ml-3 space-y-0.5 border-l border-slate-200 pl-2">
                      {group.children.map((leaf) => (
                        <li key={leaf.slug}>
                          <button
                            type="button"
                            onClick={() => pickCategory(branch.code, leaf.slug)}
                            aria-current={filters.sub === leaf.slug ? 'true' : undefined}
                            className={`flex w-full items-center rounded-lg px-1 py-0.5 text-left text-sm hover:bg-slate-50 ${filters.sub === leaf.slug ? 'font-bold text-indigo-700' : 'text-slate-600'}`}
                          >
                            <span className="flex-1">{leaf.name}</span>
                            <span className="text-xs text-slate-500">{subCounts[leaf.id] ?? 0}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-1">
            {categories.map((c) => (
              <label key={c.code} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1 text-sm text-slate-700 hover:bg-slate-50">
                <input type="radio" name="cat" checked={filters.cat === c.code} onChange={() => pickCategory(c.code)} className="h-4 w-4 accent-indigo-600" />
                <CategoryIcon category={c} size={16} />
                <span className="flex-1">{c.label}</span>
                <span className="text-xs text-slate-500">{counts[c.code] ?? 0}</span>
              </label>
            ))}
          </div>
        )}
      </Section>

      <Section title="Tip licitatie" active={types.length > 0}>
        <div className="space-y-1">
          {TYPES.map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1 text-sm text-slate-700 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={types.includes(key)}
                onChange={() => set({ type: (types.includes(key) ? types.filter((t) => t !== key) : [...types, key]).join(',') })}
                className="h-4 w-4 accent-indigo-600"
              />
              {label}
            </label>
          ))}
        </div>
      </Section>

      {definitions
        .filter((d) => d.kind !== 'TEXT')
        .map((d) => (
          <AttributeFilter key={d.key} definition={d} filters={filters} set={set} counts={attributeCounts[d.key] ?? {}} />
        ))}

      <Section title="Judet" active={Boolean(filters.county)}>
        <select
          value={filters.county}
          onChange={(event) => set({ county: event.target.value })}
          aria-label="Judet"
          className="w-full rounded-xl border-0 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
        >
          <option value="">Toata tara</option>
          {COUNTIES.map((county) => (
            <option key={county} value={county}>
              {county}
            </option>
          ))}
        </select>
      </Section>
    </aside>
  )
}

// One characteristic of the chosen group / subcategory: checkboxes with counts (lists; values without listings
// stay hidden behind "Arata toate") or a from-to range (numbers, in the characteristic's unit)
function AttributeFilter({ definition, filters, set, counts }) {
  const [all, setAll] = useState(false)
  const name = `a.${definition.key}`
  if (definition.kind === 'NUMBER') {
    const input =
      'rounded-xl border-0 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none'
    return (
      <Section title={definition.unit ? `${definition.label} (${definition.unit})` : definition.label} active={Boolean(filters[`${name}.min`] || filters[`${name}.max`])}>
        <div className="grid grid-cols-2 gap-2">
          <input
            value={filters[`${name}.min`] ?? ''}
            onChange={(event) => set({ [`${name}.min`]: event.target.value })}
            inputMode="decimal"
            placeholder="de la"
            aria-label={`${definition.label} minim`}
            className={input}
          />
          <input
            value={filters[`${name}.max`] ?? ''}
            onChange={(event) => set({ [`${name}.max`]: event.target.value })}
            inputMode="decimal"
            placeholder="pana la"
            aria-label={`${definition.label} maxim`}
            className={input}
          />
        </div>
      </Section>
    )
  }
  const chosen = filters[name] ? filters[name].split(',') : []
  const toggle = (value) => set({ [name]: (chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value]).join(',') })
  const withListings = definition.options.filter((value) => (counts[value] ?? 0) > 0 || chosen.includes(value))
  const shown = all ? definition.options : withListings
  return (
    <Section title={definition.label} active={chosen.length > 0}>
      <div className="space-y-1">
        {shown.map((value) => (
          <label key={value} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1 text-sm text-slate-700 hover:bg-slate-50">
            <input type="checkbox" checked={chosen.includes(value)} onChange={() => toggle(value)} className="h-4 w-4 accent-indigo-600" />
            <span className="flex-1">{attributeText(definition, value)}</span>
            <span className="text-xs text-slate-500">{counts[value] ?? 0}</span>
          </label>
        ))}
        {shown.length === 0 && <p className="px-1 text-sm text-slate-600">Niciun anunt nu are inca aceasta caracteristica</p>}
        {withListings.length < definition.options.length && (
          <button type="button" onClick={() => setAll((v) => !v)} className="px-1 pt-1 text-sm font-semibold text-indigo-700 hover:underline">
            {all ? 'Arata doar cele cu anunturi' : `Arata toate (${definition.options.length})`}
          </button>
        )}
      </div>
    </Section>
  )
}

// A filter box that folds; below lg (where the filters stand above the listings) it starts folded unless it holds a
// chosen filter
function Section({ title, active = false, children }) {
  const [open, setOpen] = useState(() => active || window.matchMedia('(min-width: 64rem)').matches)
  return (
    <div className="rounded-2xl bg-white/85 p-4 shadow-sm ring-1 ring-slate-200/80">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between font-semibold text-slate-900">
        {title}
        <span aria-hidden="true" className={`text-slate-500 transition ${open ? '' : 'rotate-180'}`}>
          ▴
        </span>
      </button>
      {open && <div className="mt-3">{children}</div>}
    </div>
  )
}

// One result in "Lista" view: photo, name, price (and ≈ in the chosen currency), county, time left
function ListRow({ item, note }) {
  return (
    <Link
      to={`/items/${item.id}`}
      state={{ preview: item }}
      className="group flex gap-4 rounded-2xl bg-white/85 p-3 shadow-sm ring-1 ring-slate-200/80 transition hover:ring-indigo-300"
    >
      <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded-xl bg-slate-100">
        <ItemImage item={item} className="h-full w-full object-cover" small />
        <ActionDots item={item} className="absolute top-1.5 right-1.5" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="line-clamp-1 font-semibold text-slate-900 transition group-hover:text-indigo-600">{item.name}</p>
        <p className="mt-0.5 line-clamp-1 text-sm text-slate-600">{item.description}</p>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-2">
          <p>
            <span className="text-lg font-bold text-slate-900">{formatPrice(item.currentPrice)}</span>
            {note && <span className="ml-2 text-sm font-semibold text-slate-600">{note}</span>}
          </p>
          <p className="flex flex-wrap items-center gap-x-1 gap-y-1 text-xs text-slate-600">
            {/* the county with its pin and the title's hover colour, as on the grid cards (owner 2026-12-20) */}
            {item.county && (
              <>
                <Icon name="pin" size={14} /> {item.county} ·
              </>
            )}
            {item.active ? <Countdown endTime={item.endTime} startTime={item.startTime} active={item.active} /> : 'Incheiata'}
          </p>
        </div>
      </div>
    </Link>
  )
}
