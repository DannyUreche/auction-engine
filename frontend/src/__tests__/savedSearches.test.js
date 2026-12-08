import { describe, expect, it } from 'vitest'
import { describeSearch, hasCriteria, searchFilters, searchLink, suggestName } from '../savedSearches.js'

const categories = [{ code: 'TELEFOANE_GADGETURI', label: 'Telefoane si gadgeturi' }]
const tree = [
  {
    code: 'TELEFOANE_GADGETURI',
    groups: [{ id: 1, slug: 'telefoane', name: 'Telefoane', children: [{ id: 2, slug: 'smartphone', name: 'Smartphone-uri' }] }],
  },
]

describe('saved searches', () => {
  it('keeps only the search parameters, without empty values', () => {
    expect(searchFilters({ q: ' iphone ', cat: '', view: 'grid', sort: 'newest', 'a.memorie': '256 GB', sub: 'smartphone' })).toEqual({
      q: 'iphone',
      sort: 'newest',
      'a.memorie': '256 GB',
      sub: 'smartphone',
    })
    // characteristics only inside a subcategory
    expect(searchFilters({ q: 'x', 'a.memorie': '256 GB' })).toEqual({ q: 'x' })
  })

  it('needs something to search for', () => {
    expect(hasCriteria({ sort: 'newest', cur: 'EUR', view: 'list' })).toBe(false)
    expect(hasCriteria({ county: 'Cluj' })).toBe(true)
  })

  it('opens on the search page with the same parameters', () => {
    expect(searchLink({ q: 'ceas de mana', max: '500', view: 'grid' })).toBe('/cauta?q=ceas+de+mana&max=500')
  })

  it('describes the search and suggests a name', () => {
    const filters = { q: 'iphone', sub: 'smartphone', 'a.memorie': '128 GB,256 GB', type: 'buy', min: '100', max: '400', cur: 'EUR' }
    expect(describeSearch(filters, { categories, tree })).toEqual([
      '„iphone”',
      'Telefoane si gadgeturi',
      'Smartphone-uri',
      'memorie: 128 GB, 256 GB',
      'Cu Cumpara acum',
      '100 - 400 EUR',
    ])
    expect(suggestName(filters, { categories, tree })).toBe('„iphone” · Telefoane si gadgeturi · Smartphone-uri')
    expect(suggestName({ max: '300' })).toBe('pana la 300 RON')
    expect(suggestName({})).toBe('Cautare salvata')
  })
})
