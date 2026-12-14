import { useSyncExternalStore } from 'react'

// Economy mode ("lite"): public/theme.js decides it before the first paint (user choice, very weak hardware - 2 GB
// or 2 cores at most -, data saver, reduced motion) and puts the class "lite" on <html>. Here: reading it, changing it from the footer, and a
// watchdog that measures the first seconds of the page and turns it on when the frames are too slow, so even a
// weak phone that doesn't report its hardware stops spending its CPU on decoration.

const root = () => document.documentElement
const listeners = new Set()

export const isLite = () => typeof document !== 'undefined' && root().classList.contains('lite')

// The system setting alone (accessibility: some people get dizzy from motion)
export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Decorative motion off: the system asks for reduced motion, or economy mode is on
export const reducedMotion = () => isLite() || prefersReducedMotion()

function apply(lite) {
  if (lite === isLite()) return
  root().classList.toggle('lite', lite)
  listeners.forEach((listener) => listener())
}

// The user's choice from the footer: always lite or always full
export function setLite(lite) {
  try {
    localStorage.setItem('perf', lite ? 'lite' : 'full')
  } catch {
    // private mode: the choice lasts until the page is closed
  }
  apply(lite)
}

export function useLite() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    isLite,
    () => false,
  )
}

// React listens on its root container (and on every portal container, e.g. document.body) for all the events it
// supports, CSS animation events included. While such a listener exists, Chrome wakes the main thread for a few frames
// at every iteration of every endless animation (to deliver animationiteration), so a page full of decorative loops
// never rests even though the compositor runs them. Nothing in the app uses React's onAnimation* props, so these
// containers simply don't register animation listeners (use a ref + addEventListener on the element itself if one is
// ever needed).
// Runs fn once the page has loaded and the browser has an idle moment (work the first frames don't need);
// returns a function that cancels it
export function afterLoadIdle(fn, timeout = 2000) {
  let cancel = () => {}
  const idle = () => {
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(fn, { timeout })
      cancel = () => window.cancelIdleCallback(id)
    } else {
      const id = setTimeout(fn, 300)
      cancel = () => clearTimeout(id)
    }
  }
  if (document.readyState === 'complete') idle()
  else {
    window.addEventListener('load', idle, { once: true })
    cancel = () => window.removeEventListener('load', idle)
  }
  return () => cancel()
}

export function ignoreAnimationEvents(element) {
  if (!element) return
  const add = element.addEventListener
  element.addEventListener = function (type, listener, options) {
    if (typeof type === 'string' && type.startsWith('animation')) return
    return add.call(this, type, listener, options)
  }
}

// Frame watchdog. A few seconds after the page has loaded it times the frames for 3 s while the tab is visible, and
// does it again 4 s later. Only when the typical frame (the median, so a handful of long frames while images decode
// or a chunk loads don't count) is slower than 24 per second both times is the device really struggling: economy
// mode turns on, remembered as "slow:<time>", which theme.js applies on the next visits for 7 days (then it is
// measured again). The first version averaged the frames right after the load and switched ordinary laptops to
// economy mode, so its old marker "auto-lite:" is dropped. A user who chose full or lite is left alone.
const SLOW_FRAME_MS = 1000 / 24

export function watchFrameRate() {
  if (typeof window === 'undefined') return
  let saved = null
  try {
    saved = localStorage.getItem('perf')
    if (saved?.startsWith('auto-lite:')) {
      localStorage.removeItem('perf')
      saved = null
    }
  } catch {
    return
  }
  if (isLite() || saved === 'full' || saved === 'lite') return
  let slowRuns = 0
  const measure = () => {
    if (document.visibilityState !== 'visible' || isLite()) return
    const gaps = []
    let last = 0
    const start = performance.now()
    const tick = (now) => {
      if (last) gaps.push(now - last)
      last = now
      if (now - start < 3000) {
        requestAnimationFrame(tick)
        return
      }
      // a hidden or covered window gets (almost) no frames: that says nothing about the device
      if (document.visibilityState !== 'visible' || gaps.length < 20) return
      gaps.sort((a, b) => a - b)
      if (gaps[gaps.length >> 1] <= SLOW_FRAME_MS) return
      slowRuns++
      if (slowRuns < 2) {
        setTimeout(measure, 4000)
        return
      }
      try {
        localStorage.setItem('perf', `slow:${Date.now()}`)
      } catch {
        // not remembered, but still on for this visit
      }
      apply(true)
    }
    requestAnimationFrame(tick)
  }
  const later = () => setTimeout(measure, 3000)
  if (document.readyState === 'complete') later()
  else window.addEventListener('load', later, { once: true })
}
