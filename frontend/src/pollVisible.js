// Repeats `load` every `ms` while someone is looking at the page. A tab left open in the background, or a screen
// left on with nobody touching it for 20 minutes, asks the server nothing: the free database behind the site sleeps
// when nobody uses it and is billed by the hours it is awake, so one forgotten tab reloading every 30 s kept it awake
// around the clock. When the tab is shown again or the visitor comes back, `load` runs at once if a period has passed.
export const IDLE_MS = 20 * 60 * 1000

let lastInput = Date.now()
let listening = false
const resumers = new Set()

function noteInput() {
  const now = Date.now()
  const wasIdle = now - lastInput > IDLE_MS
  lastInput = now
  if (wasIdle) resumers.forEach((resume) => resume())
}

function listen() {
  if (listening || typeof window === 'undefined') return
  listening = true
  // capture: scrolls of any element count too (on phones the page scrolls inside .page-scroll)
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']) {
    window.addEventListener(type, noteInput, { passive: true, capture: true })
  }
}

// Nobody touched the page for IDLE_MS
export function userIdle(now = Date.now()) {
  return now - lastInput > IDLE_MS
}

// Whether a poll should ask the server now: the tab is visible and someone used it recently
export function pageWatched(now = Date.now()) {
  return typeof document !== 'undefined' && !document.hidden && !userIdle(now)
}

// Starts polling (the first load is up to the caller); returns the function that stops it
export function pollWhileVisible(load, ms) {
  listen()
  let last = Date.now()
  const tick = () => {
    if (!pageWatched()) return
    last = Date.now()
    load()
  }
  const resume = () => {
    if (pageWatched() && Date.now() - last >= ms) tick()
  }
  const id = setInterval(tick, ms)
  document.addEventListener('visibilitychange', resume)
  resumers.add(resume)
  return () => {
    clearInterval(id)
    document.removeEventListener('visibilitychange', resume)
    resumers.delete(resume)
  }
}
