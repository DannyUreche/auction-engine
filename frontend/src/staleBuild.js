// After a deploy the hashed files of the old build are gone (404), so a tab opened before it can't load a page
// that is a separate chunk (the item page, the account, ...). Instead of the "Reincarca pagina" screen the page
// reloads by itself once and gets the new version.
const KEY = 'stale-build-reload'
const AGAIN_AFTER_MS = 10000

export function isStaleBuildError(error) {
  const text = String(error?.message ?? error ?? '')
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(text)
}

// Reloads unless it already did so in the last few seconds (then the problem is not an old build: no loop).
export function reloadForNewVersion() {
  const last = Number(sessionStorage.getItem(KEY) || 0)
  if (Date.now() - last < AGAIN_AFTER_MS) return false
  sessionStorage.setItem(KEY, String(Date.now()))
  window.location.reload()
  return true
}

// Vite fires vite:preloadError when a chunk (or its CSS) can't be loaded; preventDefault stops the error
export function installStaleBuildReload() {
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadForNewVersion()) event.preventDefault()
  })
}
