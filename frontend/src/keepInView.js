import { useLayoutEffect } from 'react'
import { scrollPageTo, scrollTop } from './pageScroll.js'

// How far to move a box sideways so it lies between `margin` and `room - margin`: 0 when it fits, a box wider than
// the room goes against the left margin
export function sideShift(left, right, room, margin = 8) {
  if (left < margin) return margin - left
  if (right > room - margin) return Math.max(margin - left, room - margin - right)
  return 0
}

// How far to scroll the page down so a popup's bottom shows above `bottom` without its top going under `top` (the
// sticky header); 0 when it shows already
export function scrollNeeded(box, top, bottom, margin = 8) {
  if (box.bottom <= bottom - margin) return 0
  return Math.max(0, Math.min(box.bottom - (bottom - margin), box.top - (top + margin)))
}

// Keeps an open popup (a menu under its button) on the screen. A menu aligned to its button's right edge ran off the
// left side of a phone when the button wrapped to the start of a row (owner 2026-12-20: the sort menu of /cauta), and
// one aligned to the left edge can run off the right side. `ref` is the popup; the CSS `translate` property moves it,
// so its own transform and animations stay untouched. When it opens below the visible part of the page (or under the
// phone's bottom bar), the page scrolls just enough to show it.
export function useKeepInView(ref, open, margin = 8) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!open || !el) return undefined
    const fit = () => {
      el.style.translate = ''
      const box = el.getBoundingClientRect()
      const dx = sideShift(box.left, box.right, document.documentElement.clientWidth, margin)
      if (dx) el.style.translate = `${Math.round(dx)}px 0`
    }
    fit()
    const bar = document.querySelector('[data-bottom-bar]')?.getBoundingClientRect()
    const bottom = bar && bar.height > 0 && bar.top < window.innerHeight ? bar.top : window.innerHeight
    const top = document.querySelector('header.sticky')?.getBoundingClientRect().bottom ?? 0
    const by = scrollNeeded(el.getBoundingClientRect(), Math.max(0, top), bottom, margin)
    if (by > 0) scrollPageTo(scrollTop() + by, 'smooth')
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [ref, open, margin])
}
