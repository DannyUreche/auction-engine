import { useSyncExternalStore } from 'react'

// Economy mode ("lite"): public/theme.js decides it before the first paint (user choice, weak hardware, data
// saver, reduced motion) and puts the class "lite" on <html>. Here: reading it, changing it from the footer, and a
// watchdog that measures the first seconds of the page and turns it on when the frames are too slow, so even a
// weak phone that doesn't report its hardware stops spending its CPU on decoration.

const root = () => document.documentElement
const listeners = new Set()

export const isLite = () => typeof document !== 'undefined' && root().classList.contains('lite')

// Decorative motion off: the system asks for reduced motion, or economy mode is on
export const reducedMotion = () =>
  isLite() || (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)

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
export function ignoreAnimationEvents(element) {
  if (!element) return
  const add = element.addEventListener
  element.addEventListener = function (type, listener, options) {
    if (typeof type === 'string' && type.startsWith('animation')) return
    return add.call(this, type, listener, options)
  }
}

// After the page has loaded: count the frames for 2 s while the tab is visible. Under 24 per second the phone is
// struggling, so economy mode turns on (remembered as "auto-lite:<time>", which theme.js applies on the next visits
// for 7 days, then it is measured again). A user who chose full or lite is left alone.
export function watchFrameRate() {
  if (typeof window === 'undefined' || isLite()) return
  let saved = null
  try {
    saved = localStorage.getItem('perf')
  } catch {
    return
  }
  if (saved === 'full' || saved === 'lite' || (saved?.startsWith('auto-lite:') && isLite())) return
  const measure = () => {
    if (document.visibilityState !== 'visible') return
    let frames = 0
    const start = performance.now()
    const tick = (now) => {
      frames++
      if (now - start < 2000) {
        requestAnimationFrame(tick)
        return
      }
      if (document.visibilityState !== 'visible') return
      if ((frames * 1000) / (now - start) < 24) {
        try {
          localStorage.setItem('perf', `auto-lite:${Date.now()}`)
        } catch {
          // not remembered, but still on for this visit
        }
        apply(true)
      }
    }
    requestAnimationFrame(tick)
  }
  const later = () => setTimeout(measure, 1500)
  if (document.readyState === 'complete') later()
  else window.addEventListener('load', later, { once: true })
}
