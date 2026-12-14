import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// pollVisible keeps module state (the last input, its listeners): every test imports a fresh copy
async function freshModule() {
  vi.resetModules()
  return import('../pollVisible.js')
}

describe('pollWhileVisible', () => {
  let doc
  let windowListeners
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-14T12:00:00Z'))
    const docListeners = {}
    doc = {
      hidden: false,
      addEventListener: (type, listener) => (docListeners[type] = listener),
      removeEventListener: vi.fn((type) => delete docListeners[type]),
      fire: (type) => docListeners[type]?.(),
    }
    windowListeners = {}
    vi.stubGlobal('document', doc)
    vi.stubGlobal('window', { addEventListener: (type, listener) => (windowListeners[type] = listener) })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('asks only while the tab is visible and catches up when it is shown again', async () => {
    const { pollWhileVisible } = await freshModule()
    const load = vi.fn()
    const stop = pollWhileVisible(load, 30_000)
    vi.advanceTimersByTime(30_000)
    expect(load).toHaveBeenCalledTimes(1)

    doc.hidden = true
    vi.advanceTimersByTime(120_000)
    expect(load).toHaveBeenCalledTimes(1)

    doc.hidden = false
    doc.fire('visibilitychange')
    expect(load).toHaveBeenCalledTimes(2) // a period went by: at once, not at the next tick

    stop()
    vi.advanceTimersByTime(120_000)
    expect(load).toHaveBeenCalledTimes(2)
    expect(doc.removeEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
  })

  it('stops after 20 minutes without input and resumes on the next touch', async () => {
    const { pollWhileVisible, userIdle, pageWatched, IDLE_MS } = await freshModule()
    const load = vi.fn()
    pollWhileVisible(load, 60_000)
    vi.advanceTimersByTime(IDLE_MS + 60_000)
    expect(userIdle()).toBe(true)
    expect(pageWatched()).toBe(false)
    const whileIdle = load.mock.calls.length
    vi.advanceTimersByTime(10 * 60_000)
    expect(load).toHaveBeenCalledTimes(whileIdle)

    windowListeners.pointerdown()
    expect(userIdle()).toBe(false)
    expect(load).toHaveBeenCalledTimes(whileIdle + 1)
  })
})

describe('pageWatched', () => {
  it('is false without a document', async () => {
    const { pageWatched } = await freshModule()
    expect(pageWatched()).toBe(false)
  })
})
