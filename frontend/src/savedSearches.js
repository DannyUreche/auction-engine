// Saved searches: the URL parameters of the search page (/cauta) with a name; the server checks them, counts the
// matches and sends a notification when a new auction matches (GET/POST/PUT/DELETE /api/alerts)
import { findCategory, locateSubcategory } from './categories.js'

export const SEARCH_KEYS = ['q', 'cat', 'sub', 'type', 'county', 'min', 'max', 'cur', 'sort']
const TYPE_LABELS = { buy: 'Cu Cumpara acum', dutch: 'Licitatii olandeze', today: 'Se termina azi', soon: 'Incep curand' }

// The parameters a saved search keeps (no empty values; characteristics only inside a subcategory)
export function searchFilters(filters) {
  const out = {}
  for (const [key, raw] of Object.entries(filters ?? {})) {
    const value = raw == null ? '' : String(raw).trim()
    if (!value) continue
    if (SEARCH_KEYS.includes(key) || (key.startsWith('a.') && filters.sub)) out[key] = value
  }
  return out
}

// Something to search for (the currency and the sorting alone are not a search)
export function hasCriteria(filters) {
  return Object.keys(searchFilters(filters)).some((key) => key !== 'cur' && key !== 'sort')
}

export function searchLink(filters) {
  return `/cauta?${new URLSearchParams(searchFilters(filters))}`
}

// Short labels of what the search looks for: „text”, category, subcategory, characteristics, types, county, price
export function describeSearch(filters, { categories = [], tree = [] } = {}) {
  const f = searchFilters(filters)
  const place = locateSubcategory(tree, f.sub)
  const labels = []
  if (f.q) labels.push(`„${f.q}”`)
  const category = f.cat || place?.category?.code
  if (category) labels.push(findCategory(categories, category).label)
  if (place) labels.push((place.leaf ?? place.group).name)
  else if (f.sub) labels.push(f.sub)
  const ranges = {}
  for (const [key, value] of Object.entries(f)) {
    if (!key.startsWith('a.')) continue
    const [, name, bound] = key.split('.')
    if (bound) (ranges[name] ??= {})[bound] = value
    else labels.push(`${name.replace(/_/g, ' ')}: ${value.split(',').join(', ')}`)
  }
  for (const [name, { min, max }] of Object.entries(ranges)) labels.push(`${name.replace(/_/g, ' ')}: ${min ?? '…'} - ${max ?? '…'}`)
  if (f.type) labels.push(...f.type.split(',').map((type) => TYPE_LABELS[type] ?? type))
  if (f.county) labels.push(`jud. ${f.county}`)
  const cur = f.cur || 'RON'
  if (f.min && f.max) labels.push(`${f.min} - ${f.max} ${cur}`)
  else if (f.min) labels.push(`de la ${f.min} ${cur}`)
  else if (f.max) labels.push(`pana la ${f.max} ${cur}`)
  return labels
}

// A name to start from: the first three labels
export function suggestName(filters, context) {
  const name = describeSearch(filters, context).slice(0, 3).join(' · ')
  return (name || 'Cautare salvata').slice(0, 80)
}
