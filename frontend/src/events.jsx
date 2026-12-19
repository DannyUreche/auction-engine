import { useEffect, useRef, useState } from 'react'

// O singura conexiune la /api/events pentru toata pagina, impartita intre toate componentele care asculta.
// (Browserul permite doar cateva conexiuni deschise in acelasi timp catre un server; cu cate o conexiune
// pentru fiecare componenta, cateva taburi deschise ar bloca restul cererilor.)
const listeners = new Set()
const statusListeners = new Set()
let source = null
let connected = false
// The signed-in user's ticket from /users/me: with it the stream also carries that user's own pings (notification,
// message, typing, read), which the server sends to nobody else
let ticket = null

function setConnected(value) {
  connected = value
  statusListeners.forEach((listener) => listener(value))
}

function subscribe(listener, onStatus) {
  listeners.add(listener)
  if (onStatus) statusListeners.add(onStatus)

  if (!source) open()
  onStatus?.(connected)

  return () => {
    listeners.delete(listener)
    if (onStatus) statusListeners.delete(onStatus)
    // Nimeni nu mai asculta: inchidem conexiunea
    if (listeners.size === 0) {
      source.close()
      source = null
      connected = false
    }
  }
}

function open() {
  source = new EventSource(ticket ? `/api/events?me=${encodeURIComponent(ticket)}` : '/api/events')
  const forward = (type) => (message) => {
    const event = { type, ...JSON.parse(message.data) }
    listeners.forEach((l) => l(event))
  }
  source.addEventListener('connected', () => setConnected(true))
  for (const type of ['bid', 'closed', 'deleted', 'notification', 'message', 'update', 'comment', 'typing', 'read', 'rtc', 'stream']) source.addEventListener(type, forward(type))
  source.onerror = () => setConnected(false)
}

// Called by AuthProvider when someone signs in or out (null = a visitor): an open stream is reopened with the new ticket
export function setEventTicket(value) {
  if (value === ticket) return
  ticket = value
  if (source) {
    source.close()
    open()
  }
}

// Asculta evenimentele in timp real de la server si apeleaza onEvent pentru fiecare.
// Evenimente: { type: 'bid' | 'closed' | 'deleted' | 'notification' | 'message', itemId, amount, username }
// EventSource se reconecteaza singur daca pica.
// The event types that change an item (price, state). The others (comment, typing, read, message, notification,
// rtc, stream) don't, and rtc/stream carry a live show's id in itemId - never refetch an item for those.
export const isItemChange = (event) => event.type === 'bid' || event.type === 'closed' || event.type === 'update' || event.type === 'deleted'

// It doesn't re-render its component by itself: with the connection state in every listener, the whole page (the
// home page, the header, the watchlist provider around the app...) re-rendered when the connection opened or dropped.
export function useAuctionEvents(onEvent) {
  const handlerRef = useRef(onEvent)

  // Pastram mereu ultima versiune a functiei, fara sa redeschidem conexiunea
  useEffect(() => {
    handlerRef.current = onEvent
  })

  useEffect(() => subscribe((event) => handlerRef.current(event)), [])
}

// The same subscription, and true while the connection is up: only for the components that show it (they re-render
// whenever it opens or drops)
export function useLiveConnection(onEvent) {
  const handlerRef = useRef(onEvent)
  const [isConnected, setIsConnected] = useState(false)

  useEffect(() => {
    handlerRef.current = onEvent
  })

  useEffect(() => subscribe((event) => handlerRef.current?.(event), setIsConnected), [])

  return isConnected
}

// Mic indicator "Live" care arata ca pagina primeste actualizari instant
export function LiveBadge({ connected }) {
  return (
    <span
      title={connected ? 'Pagina se actualizeaza instant' : 'Se reconecteaza...'}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        connected ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'animate-pulse bg-emerald-500' : 'bg-slate-400'}`} />
      {connected ? 'Live' : 'Offline'}
    </span>
  )
}
