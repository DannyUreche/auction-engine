import { useEffect, useRef, useState } from 'react'
import { groupCount } from '../categories.js'
import { useKeepInView } from '../keepInView.js'
import { CategoryIcon, Icon } from './icons.jsx'

// The categories menu: the main categories on the left (with arrows), the groups and subcategories of the
// one under the mouse / focus on the right. On phones the list and the panel take turns (with a back button).
// onPick(cat, sub): cat = category code or '' (all), sub = subcategory slug or '' (whole category).
export function CategoryMegaMenu({ tree, categories, cat, sub, counts, subCounts, onPick, onClose }) {
  const [active, setActive] = useState(cat || tree[0]?.code || '')
  const [panelOnPhone, setPanelOnPhone] = useState(Boolean(cat))
  const current = tree.find((c) => c.code === active)
  const label = (code) => categories.find((c) => c.code === code) ?? { code, label: code }
  // per-subcategory counts only exist for the category being searched
  const leafCount = (node) => (active === cat && subCounts ? subCounts[node.id] ?? 0 : null)
  const pick = (code, slug = '') => {
    onPick(code, slug)
    onClose()
  }

  return (
    <div className="stay-dark flex max-h-[75vh] w-full overflow-hidden rounded-2xl bg-slate-900 text-slate-100 shadow-2xl ring-1 ring-white/10">
      <ul className={`menu-scroll w-full shrink-0 overflow-y-auto border-white/10 p-2 md:block md:w-72 md:border-r ${panelOnPhone ? 'hidden' : ''}`}>
        <li>
          <button
            type="button"
            onClick={() => pick('')}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-white/10 ${!cat ? 'bg-white/10 text-white' : 'text-slate-200'}`}
          >
            <Icon name="columns" size={18} /> <span className="flex-1">Toate categoriile</span>
          </button>
        </li>
        {tree.map((c) => (
          <li key={c.code}>
            <button
              type="button"
              onMouseEnter={() => setActive(c.code)}
              onFocus={() => setActive(c.code)}
              onClick={() => {
                setActive(c.code)
                setPanelOnPhone(true)
              }}
              aria-expanded={active === c.code}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition hover:bg-white/10 ${
                active === c.code ? 'bg-white/10 text-white' : 'text-slate-200'
              }`}
            >
              <CategoryIcon category={label(c.code)} size={18} />
              <span className="flex-1">{c.label}</span>
              {counts && <span className="text-xs font-normal text-slate-300">{counts[c.code] ?? 0}</span>}
              <span aria-hidden="true" className="text-slate-300">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>

      {current && (
        <div className={`menu-scroll min-w-0 flex-1 overflow-y-auto p-4 md:block ${panelOnPhone ? '' : 'hidden'}`}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setPanelOnPhone(false)} className="rounded-lg px-2 py-1 text-sm font-semibold text-indigo-300 hover:bg-white/10 md:hidden">
              ‹ Inapoi
            </button>
            <button
              type="button"
              onClick={() => pick(current.code)}
              className="flex items-center gap-2 rounded-lg px-2 py-1 text-base font-bold text-white hover:bg-white/10"
            >
              <CategoryIcon category={label(current.code)} size={20} /> Tot din {current.label} <span aria-hidden="true">→</span>
            </button>
          </div>
          <div className="gap-6 sm:columns-2 xl:columns-3">
            {current.groups.map((group) => {
              const count = active === cat && subCounts ? groupCount(group, subCounts) : null
              return (
                <div key={group.slug} className="mb-4 break-inside-avoid">
                  <button
                    type="button"
                    onClick={() => pick(current.code, group.slug)}
                    className={`w-full rounded-lg px-2 py-1 text-left text-sm font-bold hover:bg-white/10 ${sub === group.slug ? 'text-indigo-300' : 'text-white'}`}
                  >
                    {group.name}
                    {count != null && <span className="ml-1.5 text-xs font-normal text-slate-300">{count}</span>}
                  </button>
                  <ul>
                    {group.children.map((leaf) => (
                      <li key={leaf.slug}>
                        <button
                          type="button"
                          onClick={() => pick(current.code, leaf.slug)}
                          className={`w-full rounded-lg px-2 py-1 text-left text-sm hover:bg-white/10 hover:text-white ${sub === leaf.slug ? 'font-semibold text-indigo-300' : 'text-slate-300'}`}
                        >
                          {leaf.name}
                          {leafCount(leaf) != null && <span className="ml-1.5 text-xs text-slate-400">{leafCount(leaf)}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

// Closes a popup on a click outside `holder` or on Escape
export function useDismiss(open, setOpen, holder) {
  useEffect(() => {
    if (!open) return
    const outside = (event) => !holder.current?.contains(event.target) && setOpen(false)
    const escape = (event) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open, setOpen, holder])
}

// "Categorii: Toate ▾" - a button that opens the menu above under it (the home filter panel)
export function CategoryMenuButton({ tree, categories, cat, sub, counts, subCounts, onPick, label }) {
  const [open, setOpen] = useState(false)
  const holder = useRef(null)
  const menu = useRef(null)
  useDismiss(open, setOpen, holder)
  useKeepInView(menu, open)
  return (
    <div ref={holder} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-slate-300 transition hover:ring-indigo-400"
      >
        <Icon name="columns" size={16} mono /> Categorii: <span className="text-indigo-700">{label}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div ref={menu} className="absolute top-full left-0 z-40 mt-2 w-[min(64rem,calc(100vw-2rem))]">
          <CategoryMegaMenu tree={tree} categories={categories} cat={cat} sub={sub} counts={counts} subCounts={subCounts} onPick={onPick} onClose={() => setOpen(false)} />
        </div>
      )}
    </div>
  )
}

// Breadcrumbs: Toate categoriile › Category › Group › Subcategory; onPick(cat, sub) for each step
export function CategoryTrail({ place, category, onPick, linkTo }) {
  const steps = [['', '', 'Toate categoriile']]
  if (category) steps.push([category.code, '', category.label])
  if (place?.group) steps.push([place.category.code, place.group.slug, place.group.name])
  if (place?.leaf) steps.push([place.category.code, place.leaf.slug, place.leaf.name])
  return (
    <nav aria-label="Categorii" className="text-sm">
      <ol className="flex flex-wrap items-center gap-1 text-slate-600">
        {steps.map(([code, slug, text], index) => {
          const last = index === steps.length - 1
          return (
            <li key={`${code}-${slug}`} className="flex items-center gap-1">
              {index > 0 && <span aria-hidden="true">›</span>}
              {last ? (
                <span aria-current="page" className="font-semibold text-slate-900">
                  {text}
                </span>
              ) : linkTo ? (
                <a href={linkTo(code, slug)} onClick={(event) => (event.preventDefault(), onPick(code, slug))} className="hover:text-indigo-700 hover:underline">
                  {text}
                </a>
              ) : (
                <button type="button" onClick={() => onPick(code, slug)} className="hover:text-indigo-700 hover:underline">
                  {text}
                </button>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

// "Tip licitatie: Toate ▾" - a button with a checklist (several choices at once, none = "Toate").
// options: [[key, label, icon]]; value: array of keys.
export function MultiChoiceButton({ title, options, value, onChange, allLabel = 'Toate', t = (text) => text }) {
  const [open, setOpen] = useState(false)
  const holder = useRef(null)
  const menu = useRef(null)
  useDismiss(open, setOpen, holder)
  useKeepInView(menu, open)
  const chosen = options.filter(([key]) => value.includes(key))
  const summary = chosen.length === 0 ? t(allLabel) : chosen.length === 1 ? t(chosen[0][1]) : `${chosen.length} ${t('alese')}`
  const toggle = (key) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key])
  return (
    <div ref={holder} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-slate-300 transition hover:ring-indigo-400"
      >
        <Icon name="filter" size={16} mono /> {t(title)}: <span className="text-indigo-700">{summary}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div ref={menu} role="group" aria-label={t(title)} className="menu-scroll absolute top-full left-0 z-40 mt-2 max-h-80 w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl bg-white p-2 shadow-xl ring-1 ring-slate-200">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-indigo-50">
            <input type="checkbox" checked={value.length === 0} onChange={() => onChange([])} className="h-4 w-4 accent-indigo-600" />
            {t(allLabel)}
          </label>
          {options.map(([key, label, icon]) => (
            <label key={key} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-indigo-50">
              <input type="checkbox" checked={value.includes(key)} onChange={() => toggle(key)} className="h-4 w-4 accent-indigo-600" />
              {icon && <Icon name={icon} size={16} />} {t(label)}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

// A from-to filter in a dropdown, like MultiChoiceButton (e.g. "An fabricatie: 2010 - 2020"); values are kept as typed
export function RangeButton({ title, unit, min, max, onChange }) {
  const [open, setOpen] = useState(false)
  const holder = useRef(null)
  const menu = useRef(null)
  useDismiss(open, setOpen, holder)
  useKeepInView(menu, open)
  const summary = min || max ? `${min || '…'} - ${max || '…'}${unit ? ` ${unit}` : ''}` : 'Oricare'
  const input =
    'w-full rounded-xl border-0 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none'
  return (
    <div ref={holder} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-slate-300 transition hover:ring-indigo-400"
      >
        <Icon name="filter" size={16} mono /> {title}: <span className="text-indigo-700">{summary}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div ref={menu} role="group" aria-label={title} className="absolute top-full left-0 z-40 mt-2 w-64 max-w-[calc(100vw-1rem)] rounded-2xl bg-white p-3 shadow-xl ring-1 ring-slate-200">
          <div className="grid grid-cols-2 gap-2">
            <input value={min} onChange={(event) => onChange(event.target.value, max)} inputMode="decimal" placeholder="de la" aria-label={`${title} minim`} className={input} />
            <input value={max} onChange={(event) => onChange(min, event.target.value)} inputMode="decimal" placeholder="pana la" aria-label={`${title} maxim`} className={input} />
          </div>
          {unit && <p className="mt-2 text-xs text-slate-600">In {unit}</p>}
        </div>
      )}
    </div>
  )
}
