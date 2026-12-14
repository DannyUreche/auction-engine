import { startTransition, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api.js'
import { useAuctionEvents } from '../events.jsx'
import { throttle } from '../throttle.js'

// The latest bids on the whole site (newest first), refreshed on live bids. One shared list per tab: the hero, the
// market strip and anything else using this hook share a single request, made at most every 1.5 s however many bids
// arrive. onBid(event) is called for each live bid, so 3D scenes can react to real activity at once. The request
// asks for 40 bids (the LIVE tape needs them) and each caller takes the first `limit`.
let shared = []
let loaded = false
let inFlight = false
const listeners = new Set()

// The same bids again (a refresh without news): nobody needs to render
const sameBids = (a, b) => a.length === b.length && a.every((bid, i) => bid.id === b[i].id && bid.amount === b[i].amount)

const fetchBids = throttle(() => {
  inFlight = true
  api('/bids/recent?limit=40', { auth: false })
    .then((bids) => {
      loaded = true
      if (sameBids(bids, shared)) return
      shared = bids
      // a transition: the hero, the strip and the margin tape re-render in small slices, not one long task
      startTransition(() => listeners.forEach((listener) => listener(bids)))
    })
    .catch(() => {})
    .finally(() => {
      inFlight = false
    })
}, 1500)

export function useLiveBids(onBid, limit = 8) {
  const [bids, setBids] = useState(shared)
  const onBidRef = useRef(onBid)

  useEffect(() => {
    onBidRef.current = onBid
  })

  useEffect(() => {
    listeners.add(setBids)
    // The first subscriber asks; the ones mounting with it get the same answer (or a retry if that request failed).
    // Asking again for every new subscriber while the list was empty (a site without bids yet) made a second
    // request and a re-render of the whole hero 1.5 s after the page opened.
    if (listeners.size === 1 || (!loaded && !inFlight)) fetchBids()
    else setBids(shared)
    return () => listeners.delete(setBids)
  }, [])

  useAuctionEvents((event) => {
    if (event.type !== 'bid') return
    fetchBids()
    onBidRef.current?.(event)
  })

  return useMemo(() => bids.slice(0, limit), [bids, limit])
}
