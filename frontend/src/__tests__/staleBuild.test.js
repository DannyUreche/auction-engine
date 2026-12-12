import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isStaleBuildError, reloadForNewVersion } from '../staleBuild.js'

describe('isStaleBuildError', () => {
  it('recognises the messages browsers give for a missing chunk', () => {
    expect(isStaleBuildError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/ItemDetail-abc.js'))).toBe(true)
    expect(isStaleBuildError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isStaleBuildError(new TypeError('error loading dynamically imported module'))).toBe(true)
    expect(isStaleBuildError(new Error('Unable to preload CSS for /assets/Account-abc.css'))).toBe(true)
  })

  it('leaves ordinary errors alone', () => {
    expect(isStaleBuildError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(false)
    expect(isStaleBuildError(null)).toBe(false)
  })
})

describe('reloadForNewVersion', () => {
  let store
  let reload
  beforeEach(() => {
    store = {}
    reload = vi.fn()
    vi.stubGlobal('sessionStorage', { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) })
    vi.stubGlobal('window', { location: { reload } })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('reloads once, then not again right away (no reload loop)', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'))
    expect(reloadForNewVersion()).toBe(true)
    expect(reloadForNewVersion()).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date('2026-12-12T12:00:11Z'))
    expect(reloadForNewVersion()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })
})
