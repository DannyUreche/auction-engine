import { flushSync } from 'react-dom'

// Smooth page changes with the browser's View Transitions API (Chrome, Edge, Safari 18+; elsewhere a normal
// navigation). The update runs inside flushSync so React has painted the new page when the browser takes its
// "after" picture. Off when the system asks for less motion.
export function canTransition() {
  return (
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

// A plain left click without modifier keys (new tab / window clicks keep the normal link behaviour)
export function isPlainClick(event) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.defaultPrevented
}

// Navigate with a cross-fade; `named` = [[element, name]] pairs that morph into the element with the same
// view-transition-name on the next page (e.g. the card photo into the item page photo). Names are set only for this
// transition, because a name must be unique on the page and the same item can be shown twice.
export function navigateWithTransition(navigate, to, options, named = []) {
  if (!canTransition()) {
    navigate(to, options)
    return
  }
  named.forEach(([element, name]) => element && (element.style.viewTransitionName = name))
  const transition = document.startViewTransition(() => flushSync(() => navigate(to, options)))
  transition.finished.finally(() => named.forEach(([element]) => element && (element.style.viewTransitionName = '')))
}

// onClick for a <Link>: takes over plain clicks and runs them as a transition
export function transitionClick(navigate, to, options, getNamed = () => []) {
  return (event) => {
    if (!canTransition() || !isPlainClick(event)) return
    event.preventDefault()
    navigateWithTransition(navigate, to, options, getNamed(event))
  }
}
