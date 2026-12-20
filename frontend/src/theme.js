import { useSyncExternalStore } from 'react'

// The site's four looks: two palettes - the original neon one ("mov") and the yellow-and-black one ("galben",
// owner 2026-12-20: same layout, other colours) - each by day and by night. public/theme.js puts the classes on
// <html> before the first paint (.dark = night, .galben = the yellow palette) from localStorage `theme`
// (light/dark) and `palette` (galben, else the neon one); this module reads and changes them afterwards.
export const THEMES = [
  { id: 'mov-zi', palette: 'mov', dark: false, label: 'Mov zi' },
  { id: 'mov-noapte', palette: 'mov', dark: true, label: 'Mov noapte' },
  { id: 'galben-zi', palette: 'galben', dark: false, label: 'Galben zi' },
  { id: 'galben-noapte', palette: 'galben', dark: true, label: 'Galben noapte' },
]

// Colour of the browser's own bars on phones (meta theme-color)
const BAR_COLORS = { mov: '#4f46e5', 'galben-zi': '#ffd100', 'galben-noapte': '#000000' }

export function themeOf(root = document.documentElement) {
  const palette = root.classList.contains('galben') ? 'galben' : 'mov'
  return `${palette}-${root.classList.contains('dark') ? 'noapte' : 'zi'}`
}

export function barColor(id) {
  return id.startsWith('galben') ? BAR_COLORS[id] : BAR_COLORS.mov
}

export function applyTheme(id, { root = document.documentElement, storage = globalThis.localStorage } = {}) {
  const theme = THEMES.find((t) => t.id === id)
  if (!theme) return
  root.classList.toggle('dark', theme.dark)
  root.classList.toggle('galben', theme.palette === 'galben')
  try {
    storage.setItem('theme', theme.dark ? 'dark' : 'light')
    if (theme.palette === 'galben') storage.setItem('palette', 'galben')
    else storage.removeItem('palette')
  } catch {
    // private mode / storage full: the choice lasts until the page is closed
  }
  root.ownerDocument?.querySelector('meta[name="theme-color"]')?.setAttribute('content', barColor(id))
}

// The <html> class list is the one source of truth: every reader re-renders when it changes
function subscribe(onChange) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

export function useTheme() {
  return useSyncExternalStore(subscribe, themeOf)
}

export function usePalette() {
  return useSyncExternalStore(subscribe, () => (document.documentElement.classList.contains('galben') ? 'galben' : 'mov'))
}
