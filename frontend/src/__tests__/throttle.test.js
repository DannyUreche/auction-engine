import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { throttle } from '../throttle.js'

describe('throttle', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('runs the first call at once and folds a burst into one trailing call', () => {
    const fn = vi.fn()
    const run = throttle(fn, 1000)
    run(1)
    run(2)
    run(3)
    run(4)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenLastCalledWith(1)
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(2)
    expect(fn).toHaveBeenLastCalledWith(4)
  })

  it('lets calls through again once the window has passed', () => {
    const fn = vi.fn()
    const run = throttle(fn, 500)
    run()
    vi.advanceTimersByTime(600)
    run()
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
