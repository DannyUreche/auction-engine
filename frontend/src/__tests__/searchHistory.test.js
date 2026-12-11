import { describe, expect, it } from 'vitest'
import { clearHistory, forgetSearch, HISTORY_LIMIT, loadHistory, rememberSearch } from '../searchHistory.js'

function memory() {
  const data = {}
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => (data[k] = String(v)) }
}

describe('search history', () => {
  it('keeps the newest first, without repeats or one-letter searches', () => {
    const s = memory()
    rememberSearch('bicicleta', s)
    rememberSearch('  laptop   gaming ', s)
    rememberSearch('x', s)
    rememberSearch('BICICLETA', s)
    expect(loadHistory(s)).toEqual(['BICICLETA', 'laptop gaming'])
  })

  it(`keeps at most ${HISTORY_LIMIT}`, () => {
    const s = memory()
    for (let i = 0; i < 15; i++) rememberSearch(`cautare ${i}`, s)
    expect(loadHistory(s)).toHaveLength(HISTORY_LIMIT)
    expect(loadHistory(s)[0]).toBe('cautare 14')
  })

  it('forgets one search or all of them and survives broken storage', () => {
    const s = memory()
    rememberSearch('telefon', s)
    rememberSearch('ceas', s)
    expect(forgetSearch('telefon', s)).toEqual(['ceas'])
    expect(clearHistory(s)).toEqual([])
    s.setItem('searchHistory', '{not json')
    expect(loadHistory(s)).toEqual([])
    expect(loadHistory(undefined)).toEqual([])
  })
})
