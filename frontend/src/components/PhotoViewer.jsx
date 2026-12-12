import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { photoSrcSet } from './ItemImage.jsx'

// Photos opened from the item page (owner, 2026-12-12: "like most shops"): on phones the whole screen, black,
// swipe between photos; on computers a big dark box (not the whole screen) with arrows, the counter and
// thumbnails, keys ← → and Escape, a click on the photo zooms in where you clicked.
export default function PhotoViewer({ urls, name, start = 0, onClose }) {
  const strip = useRef(null)
  const [index, setIndex] = useState(start)
  const [zoom, setZoom] = useState(null) // { x, y } in % while zoomed in

  // Open on the photo that was tapped; lock the page behind (on phones the .page-scroll box scrolls, see pageScroll.js)
  useEffect(() => {
    const box = strip.current
    if (box) box.scrollLeft = start * box.clientWidth
    const locked = [document.body, document.querySelector('.page-scroll')].filter(Boolean)
    const before = locked.map((element) => element.style.overflow)
    locked.forEach((element) => (element.style.overflow = 'hidden'))
    return () => locked.forEach((element, i) => (element.style.overflow = before[i]))
  }, [start])

  const show = (next) => {
    const box = strip.current
    const target = (next + urls.length) % urls.length
    setZoom(null)
    box?.scrollTo({ left: target * box.clientWidth, behavior: 'smooth' })
  }
  const latest = useRef({ index, show, onClose })
  latest.current = { index, show, onClose }
  useEffect(() => {
    const keys = (event) => {
      const { index: at, show: go, onClose: close } = latest.current
      if (event.key === 'Escape') close()
      else if (event.key === 'ArrowRight') go(at + 1)
      else if (event.key === 'ArrowLeft') go(at - 1)
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  }, [])

  function toggleZoom(event) {
    if (zoom) return setZoom(null)
    const rect = event.currentTarget.getBoundingClientRect()
    setZoom({ x: ((event.clientX - rect.left) / rect.width) * 100, y: ((event.clientY - rect.top) / rect.height) * 100 })
  }

  return createPortal(
    <div className="stay-dark fixed inset-0 z-[80] flex items-center justify-center bg-black sm:bg-black/85 sm:p-6 lg:p-10" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Pozele pentru ${name}`}
        onClick={(event) => event.stopPropagation()}
        className="relative flex h-full w-full flex-col bg-black text-white sm:max-h-[54rem] sm:max-w-6xl sm:overflow-hidden sm:rounded-3xl sm:bg-slate-950 sm:shadow-2xl sm:ring-1 sm:ring-white/10"
      >
        <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <span className="rounded-full bg-black/50 px-3 py-1 text-sm font-semibold tabular-nums">
            {index + 1} / {urls.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Inchide pozele"
            className="grid h-10 w-10 place-items-center rounded-full bg-black/50 text-xl text-white ring-1 ring-white/20 hover:bg-white/15"
          >
            ✕
          </button>
        </div>

        <div
          ref={strip}
          onScroll={(event) => setIndex(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}
          className={`flex min-h-0 flex-1 snap-x snap-mandatory [scrollbar-width:none] ${zoom ? 'overflow-hidden' : 'overflow-x-auto'}`}
        >
          {urls.map((url, position) => (
            <div key={url} className="relative grid h-full w-full shrink-0 snap-center place-items-center overflow-hidden">
              <img
                src={url}
                srcSet={photoSrcSet(url)}
                sizes="100vw"
                alt={`${name} - poza ${position + 1}`}
                loading={Math.abs(position - start) <= 1 ? 'eager' : 'lazy'}
                onClick={toggleZoom}
                style={position === index && zoom ? { transform: 'scale(2.2)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
                className={`h-full w-full object-contain transition-transform duration-300 ${zoom && position === index ? 'cursor-zoom-out' : 'sm:cursor-zoom-in'}`}
              />
            </div>
          ))}
        </div>

        {urls.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => show(index - 1)}
              aria-label="Poza anterioara"
              className="absolute top-1/2 left-3 hidden h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-3xl text-white ring-1 ring-white/20 hover:bg-white/15 sm:grid"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => show(index + 1)}
              aria-label="Poza urmatoare"
              className="absolute top-1/2 right-3 hidden h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-3xl text-white ring-1 ring-white/20 hover:bg-white/15 sm:grid"
            >
              ›
            </button>
            {/* phones: dots; computers: thumbnails */}
            <div className="flex justify-center gap-1.5 p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:hidden" aria-hidden="true">
              {urls.map((url, position) => (
                <span key={url} className={`h-1.5 rounded-full bg-white transition-all ${position === index ? 'w-4' : 'w-1.5 opacity-50'}`} />
              ))}
            </div>
            <div className="hidden justify-center gap-2 p-3 sm:flex">
              {urls.map((url, position) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => show(position)}
                  aria-label={`Poza ${position + 1}`}
                  aria-current={position === index}
                  className={`h-16 w-16 overflow-hidden rounded-xl ring-2 transition ${position === index ? 'ring-white' : 'opacity-60 ring-transparent hover:opacity-100'}`}
                >
                  <img src={`${url}?size=thumb`} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
