import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { reducedMotion } from './perf.js'
import { onPageScroll, pageScroller, scrollMax, scrollTop } from './pageScroll.js'

// Scroll storytelling. Any element with the attribute data-reveal fades and slides in the first time it scrolls into
// view (class "revealed"); an optional style --reveal-delay staggers groups. One IntersectionObserver for the whole
// app (useRevealObserver in Layout), which also picks up elements added later. With reduced motion, or without
// IntersectionObserver, everything is simply visible.
// The same hook pauses decoration that nobody sees: an element with the attribute data-motion gets the class
// "motion-paused" (CSS animations inside it stop) while it is off screen, so the browser doesn't tick its endless
// animations on every frame of the page.
export function useRevealObserver() {
  const { pathname } = useLocation()
  useEffect(() => {
    // With reduced motion (or without IntersectionObserver) everything is shown at once and nothing is paused
    const observe = !reducedMotion() && 'IntersectionObserver' in window
    // null (not false) when off: the clean-up calls io?.disconnect(), and ?. only skips null/undefined - with false
    // it threw on every page change for visitors with reduced motion / economy mode
    const io = !observe
      ? null
      : new IntersectionObserver(
        (entries) =>
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return
            entry.target.classList.add('revealed')
            io.unobserve(entry.target)
          }),
        { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
      )
    const motion = !observe
      ? null
      : new IntersectionObserver(
        (entries) => entries.forEach((entry) => entry.target.classList.toggle('motion-paused', !entry.isIntersecting)),
        { rootMargin: '100px 0px' },
      )
    const reveal = (el) => {
      if (el.classList.contains('revealed')) return
      if (io) io.observe(el)
      else el.classList.add('revealed')
    }
    // Looks only inside `root` (the page at the start, afterwards just the elements React adds): scanning the whole
    // document on every change cost ~1.3 s of a throttled phone's start, since countdowns and live prices change the
    // DOM many times a second
    const watch = (root) => {
      if (root.matches?.('[data-reveal]')) reveal(root)
      if (motion && root.matches?.('[data-motion]')) motion.observe(root)
      root.querySelectorAll('[data-reveal]').forEach(reveal)
      if (motion) root.querySelectorAll('[data-motion]').forEach((el) => motion.observe(el))
    }
    watch(document.body)
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          // a text node or an element without children can't hold another element to watch
          if (node.nodeType === 1 && (node.firstElementChild || node.hasAttribute('data-reveal') || node.hasAttribute('data-motion'))) watch(node)
        }
      }
    })
    mutations.observe(document.body, { childList: true, subtree: true })
    return () => {
      io?.disconnect()
      motion?.disconnect()
      mutations.disconnect()
    }
  }, [pathname])
}

// Has this element been seen yet? (for things that should start then, like a count-up). Returns a callback ref, so
// it also works for elements that appear later (e.g. after data loads).
export function useSeen(threshold = 0.3) {
  const [element, setElement] = useState(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!element || seen) return
    if (!('IntersectionObserver' in window)) {
      setSeen(true)
      return
    }
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { threshold })
    io.observe(element)
    return () => io.disconnect()
  }, [element, seen, threshold])
  return [setElement, seen]
}

// Has this element come near the screen yet (within `margin` above or below it)? For heavy parts far down a page,
// so their code isn't downloaded, run and drawn while the page is still loading. Put the ref on an element that is
// always there (and not inside a `.defer-render` box: its skipped contents never count as intersecting). On phones
// the app shell's box is the root: with the window as root, the box clips everything below its fold, so no margin
// would ever look ahead.
export function useNear(margin = '300px') {
  const ref = useRef(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (near) return
    if (!ref.current || !('IntersectionObserver' in window)) {
      setNear(true)
      return
    }
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { root: pageScroller(), rootMargin: `${margin} 0px` })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [near, margin])
  return [ref, near]
}

// Renders its children once their place comes near the screen (useNear), an empty box until then: give it about
// their height in `className`, so nothing below jumps when they appear
export function WhenNear({ children, className = '' }) {
  const [ref, near] = useNear()
  return near ? children : <div ref={ref} className={className} aria-hidden="true" />
}

// A heading whose letters rise one after another when its data-reveal parent (or itself) is revealed
export function SplitText({ text, as: Tag = 'span', className = '', step = 28 }) {
  let index = 0
  return (
    <Tag className={className} aria-label={text}>
      {text.split(' ').map((word, w) => (
        <span key={w} aria-hidden="true" className="inline-block whitespace-nowrap">
          {[...word].map((char) => (
            <span key={index} className="split-char" style={{ '--char-delay': `${index++ * step}ms` }}>
              {char}
            </span>
          ))}
          {w < text.split(' ').length - 1 && ' '}
        </span>
      ))}
    </Tag>
  )
}

// Thin gradient bar at the very top showing how far down the page you are
export function ScrollProgress() {
  const bar = useRef(null)
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const max = scrollMax()
      if (bar.current) {
        bar.current.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollTop() / max) : 0})`
        bar.current.style.opacity = max > 200 ? '1' : '0'
      }
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    // Nothing to measure at the top of a fresh page (the bar is empty): the first scroll or resize measures. Reading
    // scrollHeight while the page is still being built forced an extra style and layout pass of the whole page.
    const stopScroll = onPageScroll(onScroll)
    window.addEventListener('resize', onScroll)
    return () => {
      stopScroll()
      window.removeEventListener('resize', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <div
      ref={bar}
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[3px] origin-left bg-gradient-to-r from-sky-400 via-indigo-500 to-fuchsia-500 transition-opacity"
      style={{ transform: 'scaleX(0)' }}
    />
  )
}
