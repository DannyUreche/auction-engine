import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, fetchStats, parseDate } from '../../api.js'
import { useAuctionEvents } from '../../events.jsx'
import { useLiveBids } from '../../hero/useLiveBids.js'
import { nextBid } from './format.js'

// Real data for the design demos: the listings closing first, the newest ones, the site counters and the latest
// bids, kept current by the live events. "Simuleaza o oferta" / "Simuleaza adjudecarea" feed the same handler with
// a local event (marked simulated, nothing is sent), so the owner can see each design react without waiting for a
// real bid.

// Classic auctions that already started: the only ones a bid can change
const usable = (items) => (items ?? []).filter((item) => item.started && item.auctionType !== 'DUTCH')

let simulatedCount = 0

export function useDesignData() {
  const [ending, setEnding] = useState(null)
  const [newest, setNewest] = useState(null)
  const [stats, setStats] = useState(null)
  const [localCalls, setLocalCalls] = useState([])
  const [last, setLast] = useState(null)
  // Lots that just closed, for their moment on screen: { amount, winner } (winner null = no bid at all)
  const [closed, setClosed] = useState({})
  const fetched = useRef(new Map())

  useEffect(() => {
    let alive = true
    api('/items/search?size=30&sort=ending', { auth: false })
      .then((page) => alive && setEnding(usable(page.items)))
      .catch(() => alive && setEnding([]))
    api('/items/search?size=12&sort=newest', { auth: false })
      .then((page) => alive && setNewest(usable(page.items)))
      .catch(() => alive && setNewest([]))
    fetchStats().then((value) => alive && setStats(value))
    return () => {
      alive = false
    }
  }, [])

  const recent = useLiveBids(undefined, 12)

  const apply = useCallback((event) => {
    const dropItem = (id) => {
      const drop = (list) => list?.filter((item) => item.id !== id)
      setEnding(drop)
      setNewest(drop)
    }
    if (event.type === 'bid') {
      const patch = (list) =>
        list?.map((item) =>
          item.id === event.itemId
            ? { ...item, currentPrice: event.amount, minimumBid: nextBid(event.amount), endTime: event.endTime ?? item.endTime }
            : item,
        )
      setEnding(patch)
      setNewest(patch)
      const known = fetched.current.get(event.itemId)
      if (known) fetched.current.set(event.itemId, { ...known, currentPrice: event.amount, minimumBid: nextBid(event.amount) })
    } else if (event.type === 'closed') {
      const winner = event.username ?? null
      setClosed((map) => ({ ...map, [event.itemId]: { amount: event.amount, winner, simulated: event.simulated } }))
      // the closing keeps its moment on screen, then a real one leaves the lists (a simulated one comes back)
      setTimeout(() => {
        setClosed(({ [event.itemId]: _gone, ...rest }) => rest)
        if (!event.simulated) dropItem(event.itemId)
      }, 9000)
    } else if (event.type === 'deleted') {
      dropItem(event.itemId)
    }
    setLast({ ...event, at: Date.now() })
  }, [])

  useAuctionEvents((event) => {
    if (event.type === 'bid' || event.type === 'closed' || event.type === 'deleted') apply(event)
  })

  // A listing by id: from the lists on the page, else asked once (a live bid can name one that isn't shown)
  const findItem = useCallback(
    (id) => ending?.find((item) => item.id === id) ?? newest?.find((item) => item.id === id) ?? fetched.current.get(id),
    [ending, newest],
  )
  const loadItem = useCallback(
    async (id) => {
      const known = findItem(id)
      if (known) return known
      const item = await api(`/items/${id}`, { auth: false })
      fetched.current.set(id, item)
      return item
    },
    [findItem],
  )

  const simulateBid = useCallback(
    (item) => {
      if (!item) return
      simulatedCount += 1
      const amount = nextBid(item.currentPrice)
      const paddle = 100 + Math.floor(Math.random() * 900)
      setLocalCalls((calls) =>
        [
          {
            id: `simulare-${simulatedCount}`,
            amount,
            createdAt: new Date().toISOString(),
            bidder: { username: 'simulare' },
            item: { id: item.id, name: item.name, imageUrl: item.imageUrl },
            paddle,
            simulated: true,
          },
          ...calls,
        ].slice(0, 12),
      )
      apply({ type: 'bid', itemId: item.id, amount, username: 'simulare', paddle, name: item.name, simulated: true })
    },
    [apply],
  )

  const simulateClose = useCallback(
    (item) => {
      if (!item) return
      apply({ type: 'closed', itemId: item.id, amount: item.currentPrice, username: 'simulare', name: item.name, simulated: true })
    },
    [apply],
  )

  // The bids of the room: the real latest ones and the simulated ones, newest first
  const calls = useMemo(
    () => [...localCalls, ...recent].sort((a, b) => parseDate(b.createdAt) - parseDate(a.createdAt)).slice(0, 10),
    [localCalls, recent],
  )

  return { ending, newest, stats, calls, last, closed, findItem, loadItem, simulateBid, simulateClose }
}
