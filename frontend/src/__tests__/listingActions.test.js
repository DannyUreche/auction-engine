import { describe, expect, it } from 'vitest'
import { listingActions } from '../listingActions.js'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const listing = (fields = {}) => ({
  id: 1,
  active: true,
  auctionType: 'ENGLISH',
  startPrice: 100,
  currentPrice: 100,
  buyNowPrice: null,
  startTime: null,
  endTime: '2026-12-21T12:00:00',
  seller: { id: 7 },
  ...fields,
})

describe('listingActions', () => {
  it('offers, bids and buys on a fresh classic auction with a buy-now price', () => {
    expect(listingActions(listing({ buyNowPrice: 300 }), 1, NOW)).toEqual({ offer: true, bid: true, buy: true })
  })

  it('stops the offer once someone bid and the buy-now once the bids reach it', () => {
    expect(listingActions(listing({ currentPrice: 150, buyNowPrice: 300 }), 1, NOW)).toEqual({ offer: false, bid: true, buy: true })
    expect(listingActions(listing({ currentPrice: 300, buyNowPrice: 300 }), 1, NOW)).toEqual({ offer: false, bid: true, buy: false })
  })

  it('only buys a Dutch auction', () => {
    expect(listingActions(listing({ auctionType: 'DUTCH', startTime: '2026-12-20T10:00:00' }), null, NOW)).toEqual({ offer: false, bid: false, buy: true })
  })

  it('shows nothing on an ended, scheduled or own listing', () => {
    expect(listingActions(listing({ active: false }), 1, NOW)).toBeNull()
    expect(listingActions(listing({ endTime: '2026-12-20T11:59:00' }), 1, NOW)).toBeNull()
    expect(listingActions(listing({ startTime: '2026-12-20T13:00:00' }), 1, NOW)).toBeNull()
    expect(listingActions(listing(), 7, NOW)).toBeNull()
  })

  it('treats a visitor like any buyer', () => {
    expect(listingActions(listing(), undefined, NOW)).toEqual({ offer: true, bid: true, buy: false })
  })
})
