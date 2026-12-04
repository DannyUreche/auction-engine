import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// perf.js reads and writes the "lite" class on <html> and the user's choice in localStorage; both are stubbed here
function fakeBrowser() {
  const classes = new Set()
  const store = new Map()
  vi.stubGlobal('document', {
    documentElement: {
      classList: {
        contains: (name) => classes.has(name),
        toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
      },
    },
    readyState: 'complete',
    visibilityState: 'visible',
  })
  vi.stubGlobal('localStorage', {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  })
  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
  })
  return { classes, store }
}

describe('economy mode (perf.js)', () => {
  let browser
  beforeEach(() => {
    vi.resetModules()
    browser = fakeBrowser()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('switches the class and remembers the choice', async () => {
    const { isLite, reducedMotion, setLite } = await import('../perf.js')
    expect(isLite()).toBe(false)
    expect(reducedMotion()).toBe(false)

    setLite(true)
    expect(isLite()).toBe(true)
    expect(reducedMotion()).toBe(true)
    expect(browser.store.get('perf')).toBe('lite')

    setLite(false)
    expect(isLite()).toBe(false)
    expect(browser.store.get('perf')).toBe('full')
  })

  it('turns itself on when the page runs under 24 frames per second', async () => {
    vi.useFakeTimers()
    let now = 0
    vi.stubGlobal('performance', { now: () => now })
    // a slow phone: one frame every 100 ms
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback((now += 100)), 0))
    const { isLite, watchFrameRate } = await import('../perf.js')

    watchFrameRate()
    await vi.runAllTimersAsync()

    expect(isLite()).toBe(true)
    expect(browser.store.get('perf')).toMatch(/^auto-lite:\d+$/)
  })

  it('leaves a user who chose the full mode alone', async () => {
    browser.store.set('perf', 'full')
    vi.useFakeTimers()
    let now = 0
    vi.stubGlobal('performance', { now: () => now })
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback((now += 100)), 0))
    const { isLite, watchFrameRate } = await import('../perf.js')

    watchFrameRate()
    await vi.runAllTimersAsync()

    expect(isLite()).toBe(false)
  })
})

describe('ignoreAnimationEvents', () => {
  it('drops animation listeners and keeps every other event', async () => {
    const { ignoreAnimationEvents } = await import('../perf.js')
    const added = []
    const element = { addEventListener: (type) => added.push(type) }
    ignoreAnimationEvents(element)
    for (const type of ['click', 'animationstart', 'animationiteration', 'animationend', 'transitionend', 'pointermove']) {
      element.addEventListener(type, () => {})
    }
    expect(added).toEqual(['click', 'transitionend', 'pointermove'])
  })
})
