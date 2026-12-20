import { useEffect, useRef, useState } from 'react'
import { fetchStats } from '../api.js'
import { useAuth } from '../auth.jsx'
import { SplitText, useSeen } from '../reveal.jsx'
import CountUp from './CountUp.jsx'
import { Icon } from './icons.jsx'
import { reducedMotion } from '../perf.js'
import { onPageScroll } from '../pageScroll.js'

const STEPS = [
  ['search', 'Gasesti ceva care iti place', 'Cauti, filtrezi pe judete si categorii sau lasi feed-ul „Pentru tine” sa aleaga.'],
  ['gavel', 'Licitezi sau cumperi direct', 'Licitare automata pana la suma ta, prelungire anti-sniping, oferte private si „Cumpara acum”.'],
  ['shield', 'Banii stau in siguranta', 'Plata ajunge la vanzator doar dupa ce confirmi ca ai primit obiectul.'],
  ['star', 'Primesti si dai o nota', 'Recenzii si insigne de reputatie pentru vanzatorii de incredere.'],
]

// Home page, after the listings: how it works, told while scrolling - the title rises letter by letter, the real
// numbers count up when they come into view, a line draws itself through the steps as you scroll, and two color
// blobs move slower than the page (parallax).
export default function HowItWorks() {
  const [stats, setStats] = useState(null)
  const [statsRef, statsSeen] = useSeen()
  const section = useRef(null)
  const line = useRef(null)
  const blobs = useRef([])

  useEffect(() => {
    fetchStats().then((value) => value && setStats(value))
  }, [])

  // The line through the steps follows the scroll; the blobs drift at half speed
  useEffect(() => {
    if (reducedMotion()) {
      if (line.current) line.current.style.transform = 'scaleY(1)'
      return
    }
    let frame = 0
    const update = () => {
      frame = 0
      const rect = section.current?.getBoundingClientRect()
      if (!rect) return
      const steps = line.current?.parentElement.getBoundingClientRect()
      if (steps && line.current) {
        const progress = (window.innerHeight * 0.75 - steps.top) / steps.height
        line.current.style.transform = `scaleY(${Math.min(1, Math.max(0, progress))})`
      }
      blobs.current.forEach((blob, i) => blob && (blob.style.transform = `translateY(${-rect.top * (i ? 0.18 : 0.3)}px)`))
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    // The section sits at the bottom of the home page: follow the scroll only while it is near the screen. Measuring
    // it as soon as it mounted forced a layout of the whole page while the page was still loading.
    let stopScroll = null
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !stopScroll) {
          stopScroll = onPageScroll(onScroll)
          onScroll()
        } else if (!entry.isIntersecting && stopScroll) {
          stopScroll()
          stopScroll = null
        }
      },
      { rootMargin: '200px 0px' },
    )
    if (section.current) watcher.observe(section.current)
    return () => {
      watcher.disconnect()
      stopScroll?.()
      cancelAnimationFrame(frame)
    }
  }, [])

  // the sales totals only for admins (owner, 2026-12-20), like in the hero
  const admin = Boolean(useAuth().user?.admin)
  const numbers = stats
    ? [
        [stats.bids, 'oferte plasate'],
        admin && [stats.soldItems, 'obiecte vandute'],
        [stats.users, 'utilizatori'],
        admin && [stats.soldValue, 'RON valoare vanduta'],
      ].filter(Boolean)
    : []

  return (
    <section ref={section} className="relative mt-16 defer-render overflow-hidden rounded-3xl bg-white/85 px-6 py-12 ring-1 ring-slate-200/80 sm:px-10">
      <div ref={(el) => (blobs.current[0] = el)} aria-hidden="true" className="pointer-events-none absolute -top-10 -left-16 h-64 w-64 rounded-full bg-indigo-400/25 blur-3xl" />
      <div ref={(el) => (blobs.current[1] = el)} aria-hidden="true" className="pointer-events-none absolute top-1/2 -right-16 h-72 w-72 rounded-full bg-fuchsia-400/20 blur-3xl" />

      <div data-reveal className="relative text-center">
        <p className="text-xs font-semibold tracking-[0.25em] text-indigo-700 uppercase">Cum functioneaza</p>
        <SplitText as="h2" text="Licitezi. Castigi. Primesti" className="mt-3 text-3xl font-black tracking-tight text-slate-900 sm:text-5xl" />
      </div>

      {numbers.length > 0 && (
        <div ref={statsRef} className={`relative mt-10 grid grid-cols-2 gap-4 ${numbers.length > 2 ? 'lg:grid-cols-4' : 'mx-auto max-w-2xl'}`}>
          {numbers.map(([value, label], i) => (
            <div key={label} data-reveal style={{ '--reveal-delay': `${i * 90}ms` }} className="rounded-2xl bg-white/85 p-5 text-center shadow-sm ring-1 ring-slate-200/80">
              <p className="bg-gradient-to-r from-sky-500 via-indigo-600 to-fuchsia-600 bg-clip-text text-3xl font-black text-transparent sm:text-4xl">
                {statsSeen ? <CountUp value={value} duration={1600} /> : 0}
              </p>
              <p className="mt-1 text-sm text-slate-600">{label}</p>
            </div>
          ))}
        </div>
      )}

      <ol className="relative mx-auto mt-12 max-w-2xl pl-12">
        <span aria-hidden="true" className="absolute top-2 bottom-2 left-[18px] w-[3px] rounded-full bg-slate-200">
          <span ref={line} className="absolute inset-0 origin-top rounded-full bg-gradient-to-b from-sky-400 via-indigo-500 to-fuchsia-500" style={{ transform: 'scaleY(0)' }} />
        </span>
        {STEPS.map(([icon, title, text], i) => (
          <li key={title} data-reveal style={{ '--reveal-delay': `${i * 60}ms` }} className="relative mb-8 last:mb-0">
            <span className="absolute top-0 -left-12 grid h-10 w-10 place-items-center rounded-full bg-white shadow-md ring-2 ring-indigo-200">
              <Icon name={icon} size={20} />
            </span>
            <p className="font-semibold text-slate-900">
              {i + 1}. {title}
            </p>
            <p className="mt-1 text-sm text-slate-600">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
