import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api.js'
import { useAuctionEvents } from '../events.jsx'
import { throttle } from '../throttle.js'

// The latest bids on the whole site (newest first), refreshed on live bids. One shared list per tab: the hero, the
// market strip and anything else using this hook share a single request, made at most every 1.5 s however many bids
// arrive. onBid(event) is called for each live bid, so 3D scenes can react to real activity at once. The request
// asks for 40 bids (the LIVE tape needs them) and each caller takes the first `limit`.
let shared = []
const listeners = new Set()

const fetchBids = throttle(() => {
  api('/bids/recent?limit=40', { auth: false })
    .then((bids) => {
      shared = bids
      listeners.forEach((listener) => listener(bids))
    })
    .catch(() => {})
}, 1500)

export function useLiveBids(onBid, limit = 8) {
  const [bids, setBids] = useState(shared)
  const onBidRef = useRef(onBid)

  useEffect(() => {
    onBidRef.current = onBid
  })

  useEffect(() => {
    listeners.add(setBids)
    if (listeners.size === 1 || shared.length === 0) fetchBids()
    return () => listeners.delete(setBids)
  }, [])

  useAuctionEvents((event) => {
    if (event.type !== 'bid') return
    fetchBids()
    onBidRef.current?.(event)
  })

  return useMemo(() => bids.slice(0, limit), [bids, limit])
}
