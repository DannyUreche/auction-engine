// Where the page scrolls. On phones (< 640 px) the Layout's `.page-scroll` box scrolls instead of the document
// (index.css "Phone app shell"): when the document itself scrolls, phone browsers slide their address bar / bottom
// toolbar in and out and the fixed bottom bar moves with them. Everywhere else the document scrolls as usual.
// These helpers work for both, so scroll effects never need to know which one is active.

import { mediaMatches, PHONE } from './useMedia.js'

const BOX = '.page-scroll'

// The box when it is the scroller right now (phones), otherwise null (the window scrolls). Decided by the same
// media query as the CSS, never by reading the box's computed style: that made the browser recompute the whole
// page's styles first, hundreds of milliseconds on a phone while the page was loading.
export function pageScroller() {
  return mediaMatches(PHONE) ? document.querySelector(BOX) : null
}

export const scrollTop = () => pageScroller()?.scrollTop ?? window.scrollY

// How far the page can scroll down
export function scrollMax() {
  const box = pageScroller()
  return box ? box.scrollHeight - box.clientHeight : document.documentElement.scrollHeight - window.innerHeight
}

export function scrollPageTo(top, behavior = 'auto') {
  ;(pageScroller() ?? window).scrollTo({ top, behavior })
}

// Listens to both scrollers (the active one can change when a phone turns sideways); returns the clean-up
export function onPageScroll(listener) {
  const box = document.querySelector(BOX)
  window.addEventListener('scroll', listener, { passive: true })
  box?.addEventListener('scroll', listener, { passive: true })
  return () => {
    window.removeEventListener('scroll', listener)
    box?.removeEventListener('scroll', listener)
  }
}
