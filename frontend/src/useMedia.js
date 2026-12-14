import { useSyncExternalStore } from 'react'

// Media queries read without touching the layout: matchMedia answers from the viewport, while reading a computed
// style or an element's size makes the browser recompute the page's styles and layout first (on a phone that cost
// hundreds of milliseconds while the page was still being built). One MediaQueryList per query, shared.
const lists = new Map()

function list(query) {
  if (!lists.has(query)) lists.set(query, window.matchMedia(query))
  return lists.get(query)
}

export const mediaMatches = (query) => typeof window !== 'undefined' && list(query).matches

// The phone layout (below Tailwind's sm): the bottom bar, the shortcut row and the scrolling .page-scroll box
export const PHONE = '(max-width: 639.98px)'

// Re-renders when the query starts or stops matching
export function useMedia(query) {
  return useSyncExternalStore(
    (onChange) => {
      const media = list(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    () => list(query).matches,
    () => false,
  )
}
