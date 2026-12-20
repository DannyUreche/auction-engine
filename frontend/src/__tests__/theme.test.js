import { describe, expect, it } from 'vitest'
import { THEMES, applyTheme, barColor, themeOf } from '../theme.js'

// A stand-in for <html> (classList + the theme-color meta) and for localStorage
function fakePage(classes = []) {
  const set = new Set(classes)
  const meta = { content: '#4f46e5', setAttribute: (name, value) => (meta[name] = value) }
  const root = {
    classList: {
      contains: (name) => set.has(name),
      toggle: (name, on) => (on ? set.add(name) : set.delete(name)),
    },
    ownerDocument: { querySelector: (selector) => (selector === 'meta[name="theme-color"]' ? meta : null) },
  }
  const data = new Map()
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  }
  return { set, meta, root, storage, data }
}

describe('themeOf', () => {
  it('reads the look from the classes on <html>', () => {
    expect(themeOf(fakePage().root)).toBe('mov-zi')
    expect(themeOf(fakePage(['dark']).root)).toBe('mov-noapte')
    expect(themeOf(fakePage(['galben']).root)).toBe('galben-zi')
    expect(themeOf(fakePage(['galben', 'dark', 'lite']).root)).toBe('galben-noapte')
  })

  it('knows every look it can name', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['mov-zi', 'mov-noapte', 'galben-zi', 'galben-noapte'])
  })
})

describe('applyTheme', () => {
  it('sets the classes, remembers the choice the way public/theme.js reads it and colours the browser bar', () => {
    const page = fakePage(['lite'])
    applyTheme('galben-noapte', page)
    expect([...page.set].sort()).toEqual(['dark', 'galben', 'lite'])
    expect(page.data.get('theme')).toBe('dark')
    expect(page.data.get('palette')).toBe('galben')
    expect(page.meta.content).toBe('#000000')

    applyTheme('galben-zi', page)
    expect([...page.set].sort()).toEqual(['galben', 'lite'])
    expect(page.data.get('theme')).toBe('light')
    expect(page.meta.content).toBe('#ffd100')

    // back to the neon look: the palette key goes away, so old visitors keep the original default
    applyTheme('mov-noapte', page)
    expect([...page.set].sort()).toEqual(['dark', 'lite'])
    expect(page.data.has('palette')).toBe(false)
    expect(page.data.get('theme')).toBe('dark')
    expect(page.meta.content).toBe('#4f46e5')
  })

  it('ignores an unknown look and survives a storage that refuses writes', () => {
    const page = fakePage(['dark'])
    applyTheme('verde-zi', page)
    expect([...page.set]).toEqual(['dark'])

    const full = { setItem: () => { throw new Error('QuotaExceededError') }, removeItem: () => { throw new Error('QuotaExceededError') } }
    applyTheme('galben-zi', { root: page.root, storage: full })
    expect(themeOf(page.root)).toBe('galben-zi')
  })

  it('gives the neon look one bar colour by day and by night', () => {
    expect(barColor('mov-zi')).toBe(barColor('mov-noapte'))
  })
})
