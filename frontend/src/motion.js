// Small reusable interactions (demo 6). All of them do nothing with reduced motion or on touch screens where
// they make no sense.
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Magnetic button: it leans towards the cursor while the cursor is over it (mouse only). Spread the result on the
// element: <button {...magnetic}>
export const magnetic = {
  onPointerMove(event) {
    if (event.pointerType !== 'mouse' || reduced()) return
    const el = event.currentTarget
    const rect = el.getBoundingClientRect()
    const dx = event.clientX - (rect.left + rect.width / 2)
    const dy = event.clientY - (rect.top + rect.height / 2)
    el.style.transform = `translate(${dx * 0.18}px, ${dy * 0.28}px)`
  },
  onPointerLeave(event) {
    event.currentTarget.style.transform = ''
  },
}

// Shake an input (or anything) once, e.g. after a rejected bid
export function shake(element) {
  if (!element || reduced()) return
  element.animate(
    [{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }],
    { duration: 420, easing: 'ease-out' },
  )
}
