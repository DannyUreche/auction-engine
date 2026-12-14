import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api, formatPrice } from '../api.js'
import { useAuth } from '../auth.jsx'
import { useAuctionEvents } from '../events.jsx'
import { reducedMotion } from '../perf.js'

// "Auction room" (demo 7). RoomBackdrop sits behind the home hero: an aurora of three slowly drifting colour fields,
// a spotlight that follows the mouse and a soft ring that trails the cursor (the real cursor stays visible). It
// listens on its parent section, so it never blocks clicks.
export function RoomBackdrop() {
  const root = useRef(null)
  const ring = useRef(null)

  useEffect(() => {
    const section = root.current?.parentElement
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!section || !fine || reducedMotion()) return
    let target = null
    let pos = null
    let frame = 0
    const follow = () => {
      // the ring eases towards the pointer, so it trails a little
      pos = pos ? { x: pos.x + (target.x - pos.x) * 0.18, y: pos.y + (target.y - pos.y) * 0.18 } : { ...target }
      if (ring.current) ring.current.style.transform = `translate(${pos.x}px, ${pos.y}px) translate(-50%, -50%)`
      frame = Math.abs(target.x - pos.x) + Math.abs(target.y - pos.y) > 0.5 ? requestAnimationFrame(follow) : 0
    }
    const move = (event) => {
      const rect = section.getBoundingClientRect()
      target = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      root.current.style.setProperty('--spot-x', `${target.x}px`)
      root.current.style.setProperty('--spot-y', `${target.y}px`)
      root.current.classList.add('room-active')
      if (ring.current) ring.current.classList.toggle('room-ring-big', Boolean(event.target.closest('a, button')))
      if (!frame) frame = requestAnimationFrame(follow)
    }
    const leave = () => root.current?.classList.remove('room-active')
    section.addEventListener('pointermove', move)
    section.addEventListener('pointerleave', leave)
    return () => {
      section.removeEventListener('pointermove', move)
      section.removeEventListener('pointerleave', leave)
      cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div ref={root} aria-hidden="true" className="room pointer-events-none absolute inset-0">
      <div className="room-aurora">
        <span />
        <span />
        <span />
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.04)_1px,transparent_1px)] bg-[size:40px_40px]" />
      <div className="room-spot absolute inset-0" />
      <div ref={ring} className="room-ring" />
    </div>
  )
}

// Social proof from real activity only: a small toast in the bottom-left corner for live bids and wins ("ana a
// licitat 450 RON pe ..."). Item names come from the public item API (cached). One new toast every 2.5 s at most,
// three visible, each gone after 5 s; your own bids are skipped. Hidden on small screens.
export function ActivityToasts() {
  const { user } = useAuth()
  const [toasts, setToasts] = useState([])
  const queue = useRef([])
  const names = useRef(new Map())
  const lastShown = useRef(0)

  const itemName = async (id) => {
    if (!names.current.has(id)) {
      names.current.set(
        id,
        api(`/items/${id}`, { auth: false })
          .then((item) => item.name)
          .catch(() => null),
      )
    }
    return names.current.get(id)
  }

  useAuctionEvents(async (event) => {
    if (!['bid', 'closed'].includes(event.type) || !event.username || event.username === user?.username) return
    // bids and closings carry the item's name; older servers didn't, so it is looked up then
    const name = event.name ?? (await itemName(event.itemId))
    if (!name) return
    queue.current.push({ id: `${event.type}-${event.itemId}-${Date.now()}`, type: event.type, username: event.username, amount: event.amount, itemId: event.itemId, name })
  })

  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now()
      // same array when nothing expired, so React skips the re-render (this runs twice a second)
      setToasts((current) => (current.some((toast) => now - toast.shownAt >= 5000) ? current.filter((toast) => now - toast.shownAt < 5000) : current))
      if (queue.current.length && now - lastShown.current > 2500) {
        lastShown.current = now
        const next = queue.current.shift()
        queue.current = queue.current.slice(-5)
        setToasts((current) => [...current.slice(-2), { ...next, shownAt: now }])
      }
    }, 500)
    return () => clearInterval(id)
  }, [])

  if (toasts.length === 0) return null
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-20 left-4 z-30 hidden w-80 flex-col gap-2 sm:flex">
      {toasts.map((toast) => (
        <Link
          key={toast.id}
          to={`/items/${toast.itemId}`}
          className="activity-toast stay-dark pointer-events-auto relative flex items-center gap-3 overflow-hidden rounded-2xl bg-slate-900/85 px-3.5 py-3 text-sm text-white shadow-xl ring-1 ring-white/15 backdrop-blur-xl"
        >
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-black ${toast.type === 'closed' ? 'bg-amber-500 text-slate-950' : 'bg-indigo-500'}`}>
            {toast.username[0].toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block">
              <b>{toast.username}</b> {toast.type === 'closed' ? 'a castigat' : <>a licitat <b>{formatPrice(toast.amount)}</b></>}
            </span>
            <span className="block truncate text-indigo-100">{toast.name}</span>
            <span className="text-xs text-indigo-200">chiar acum</span>
          </span>
          <span aria-hidden="true" className="activity-life absolute inset-x-0 bottom-0 h-[3px] origin-left bg-gradient-to-r from-sky-400 to-fuchsia-500" />
        </Link>
      ))}
    </div>
  )
}
