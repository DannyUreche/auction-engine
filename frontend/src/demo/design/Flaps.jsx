import { useLayoutEffect, useRef } from 'react'
import { reducedMotion } from '../../perf.js'

// A row of split-flap cells, like the board above an auction room's rostrum. When the text changes, every cell
// that differs rattles through a few of the characters between the old and the new one (in alphabet order, as the
// drum of a real board turns) and settles with one flip; cells start one after another, left to right. Each cell has
// four halves: the new top and the old bottom stay put, the old top falls and the new bottom swings down over them.
// Only the last step is a 3D flip (two transform animations): a full board flipping every step meant ~800
// animations in half a second and the page fell seconds behind. Nothing moves while the text stays the same.

const ALPHABET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.:-'
const STEP_MS = 45
const LAST_MS = 150
const MAX_STEPS = 4

const DIGITS = '0123456789'
const isDigit = (char) => char?.length === 1 && DIGITS.includes(char)

function path(from, to) {
  if (isDigit(from) && isDigit(to)) {
    // Digits turn on a drum of their own, the short way round: a countdown ticks from 5 to 4 in one flip
    // instead of running through the letters
    const start = DIGITS.indexOf(from)
    const up = (DIGITS.indexOf(to) - start + 10) % 10
    const move = up <= 5 ? up : up - 10
    const steps = Math.min(MAX_STEPS, Math.abs(move))
    const out = []
    for (let i = 1; i < steps; i++) out.push(DIGITS[(start + Math.round((move * i) / steps) + 10) % 10])
    out.push(to)
    return out
  }
  const a = Math.max(0, ALPHABET.indexOf(from))
  const b = Math.max(0, ALPHABET.indexOf(to))
  const distance = (b - a + ALPHABET.length) % ALPHABET.length
  const steps = Math.min(MAX_STEPS, distance)
  const out = []
  for (let i = 1; i < steps; i++) out.push(ALPHABET[(a + Math.round((distance * i) / steps)) % ALPHABET.length])
  out.push(to)
  return out
}

// CSS draws the letter from data-c: as page text every letter would be there four times (once per half), which
// copy and paste and the accessibility checks would read. A row is aria-hidden; whoever uses one gives the screen
// reader its text another way.
const letter = (half, char) => {
  half.firstChild.dataset.c = char
}

function show(cell, char) {
  for (const half of cell.children) letter(half, char)
}

// The two animations a cell is running, so a new turn can stop them. Asking the element for them instead
// (getAnimations) makes the browser recompute styles on the spot, and with a board of a hundred cells that froze
// the page for seconds.
const running = new WeakMap()

function flip(cell, from, to, duration) {
  const [upper, lower, fall, rise] = cell.children
  running.get(cell)?.forEach((animation) => animation.cancel())
  letter(upper, to)
  letter(lower, from)
  letter(fall, from)
  letter(rise, to)
  const half = duration / 2
  const drop = fall.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-90deg)' }], {
    duration: half,
    easing: 'ease-in',
    fill: 'forwards',
  })
  const swing = rise.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0deg)' }], {
    duration: half,
    delay: half,
    easing: 'cubic-bezier(.3,1.5,.6,1)',
    fill: 'backwards',
  })
  running.set(cell, [drop, swing])
  swing.onfinish = () => {
    drop.cancel()
    running.delete(cell)
    show(cell, to)
  }
}

// A character passing by on the way: only the text changes
function rattle(cell, char) {
  running.get(cell)?.forEach((animation) => animation.cancel())
  running.delete(cell)
  show(cell, char)
}

export function FlapRow({ text, length, delay = 0, stagger = 10, className = '' }) {
  const ref = useRef(null)
  const shown = useRef([])
  const timers = useRef([])
  const target = (text ?? '').padEnd(length).slice(0, length)

  useLayoutEffect(() => {
    const cells = ref.current.children
    const instant = reducedMotion()
    let order = 0
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i]
      const to = target[i]
      // a cell already showing (or turning towards) its character keeps going
      if (cell.dataset.char === to) continue
      cell.dataset.char = to
      ;(timers.current[i] ?? []).forEach(clearTimeout)
      timers.current[i] = []
      const from = shown.current[i] ?? ' '
      if (instant || from === to) {
        show(cell, to)
        shown.current[i] = to
        continue
      }
      let at = delay + order * stagger
      order += 1
      let previous = from
      path(from, to).forEach((char, step, steps) => {
        const duration = step === steps.length - 1 ? LAST_MS : STEP_MS
        const before = previous
        const last = step === steps.length - 1
        timers.current[i].push(
          setTimeout(() => {
            if (last) flip(cell, before, char, duration)
            else rattle(cell, char)
            shown.current[i] = char
          }, at),
        )
        at += duration
        previous = char
      })
    }
  }, [target, delay, stagger])

  // Leaving (or React's development double mount) stops the turning cells and forgets where they were heading, so
  // a mount that follows starts them again from what they show
  useLayoutEffect(
    () => () => {
      const cells = ref.current?.children ?? []
      timers.current.forEach((pending, i) => {
        if (!pending?.length) return
        pending.forEach(clearTimeout)
        if (cells[i]) delete cells[i].dataset.char
      })
      timers.current = []
    },
    [],
  )

  return (
    <span ref={ref} className={`flaps ${className}`} style={{ '--n': length }} aria-hidden="true">
      {Array.from({ length }, (_, i) => (
        <span key={i} className="flap">
          <span className="flap-half flap-upper">
            <span />
          </span>
          <span className="flap-half flap-lower">
            <span />
          </span>
          <span className="flap-half flap-upper flap-fall">
            <span />
          </span>
          <span className="flap-half flap-lower flap-rise">
            <span />
          </span>
        </span>
      ))}
    </span>
  )
}
