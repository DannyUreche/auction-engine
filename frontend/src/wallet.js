import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { useAuctionEvents } from './events.jsx'

// The virtual wallet of the logged-in user ({ balance, reserved, available, transactions }). It changes only when this
// user bids, or gets a notification (outbid, won, sold, order steps) - not on every bid on the site
export function useWallet(user) {
  const [wallet, setWallet] = useState(null)
  const userId = user?.id

  const reload = useCallback(() => {
    if (!userId) return
    api('/wallet')
      .then(setWallet)
      .catch(() => {})
  }, [userId])

  useEffect(() => {
    reload()
  }, [reload])

  const username = user?.username
  useAuctionEvents((event) => {
    if (username && event.username === username && (event.type === 'bid' || event.type === 'notification')) reload()
  })

  return { wallet: userId ? wallet : null, reload }
}
