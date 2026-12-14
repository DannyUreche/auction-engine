import { describe, expect, it } from 'vitest'
import { changeAdminRows, changeListings, changeWatched } from '../liveListings.js'

const classic = { id: 1, auctionType: 'ENGLISH', currentPrice: 100, buyNowPrice: 300, buyNowAvailable: true, endTime: '2026-12-14T12:00:00' }
const dutch = { id: 2, auctionType: 'DUTCH', currentPrice: 500, buyNowPrice: null, buyNowAvailable: true, endTime: '2026-12-14T13:00:00' }
const plain = { id: 3, auctionType: 'ENGLISH', currentPrice: 50, buyNowPrice: null, buyNowAvailable: false, endTime: '2026-12-14T14:00:00' }
const list = [classic, dutch, plain]

describe('changeListings', () => {
  it('keeps the same array when the event is about another listing (nothing re-renders)', () => {
    expect(changeListings(list, { type: 'bid', itemId: 99, amount: 10 })).toBe(list)
    expect(changeListings(undefined, { type: 'bid', itemId: 1, amount: 10 })).toBe(undefined)
  })

  it('puts in the new price and the end time an anti-sniping bid moved', () => {
    const next = changeListings(list, { type: 'bid', itemId: 1, amount: 150, endTime: '2026-12-14T12:02:00' })
    expect(next[0]).toMatchObject({ currentPrice: 150, endTime: '2026-12-14T12:02:00', buyNowAvailable: true })
    expect(next[1]).toBe(dutch)
    expect(list[0].currentPrice).toBe(100) // the old array is untouched
  })

  it('turns buy now off once the bids reach its price, but not on a Dutch auction', () => {
    expect(changeListings(list, { type: 'bid', itemId: 1, amount: 300 })[0].buyNowAvailable).toBe(false)
    expect(changeListings(list, { type: 'update', itemId: 2, amount: 450 })[1]).toMatchObject({
      currentPrice: 450,
      buyNowAvailable: true,
      endTime: dutch.endTime,
    })
  })

  it('drops closed and deleted listings and ignores events without a price', () => {
    expect(changeListings(list, { type: 'closed', itemId: 1, amount: 150, username: 'ana' }).map((i) => i.id)).toEqual([2, 3])
    expect(changeListings(list, { type: 'deleted', itemId: 3 }).map((i) => i.id)).toEqual([1, 2])
    expect(changeListings(list, { type: 'update', itemId: 1 })).toBe(list)
  })
})

describe('changeWatched', () => {
  it('keeps an ended auction with its result', () => {
    const sold = changeWatched(list, { type: 'closed', itemId: 1, amount: 180, username: 'ana' })
    expect(sold[0]).toMatchObject({ active: false, buyNowAvailable: false, currentPrice: 180, winner: { username: 'ana' } })
    const unsold = changeWatched(list, { type: 'closed', itemId: 3 })
    expect(unsold[2]).toMatchObject({ active: false, currentPrice: 50, winner: null })
  })

  it('removes deleted items and prices bids like the other lists', () => {
    expect(changeWatched(list, { type: 'deleted', itemId: 2 }).map((i) => i.id)).toEqual([1, 3])
    expect(changeWatched(list, { type: 'bid', itemId: 3, amount: 55 })[2].currentPrice).toBe(55)
    expect(changeWatched(list, { type: 'bid', itemId: 42, amount: 55 })).toBe(list)
  })
})

describe('changeAdminRows', () => {
  const rows = [{ id: 1, active: true, currentPrice: 100, bidsCount: 2, winner: null, endTime: '2026-12-14T12:00:00' }]

  it('counts a bid and moves the end time', () => {
    expect(changeAdminRows(rows, { type: 'bid', itemId: 1, amount: 120, endTime: '2026-12-14T12:02:00' })[0]).toEqual({
      id: 1,
      active: true,
      currentPrice: 120,
      bidsCount: 3,
      winner: null,
      endTime: '2026-12-14T12:02:00',
    })
  })

  it('closes, deletes and leaves other events alone', () => {
    expect(changeAdminRows(rows, { type: 'closed', itemId: 1, amount: 120, username: 'ana' })[0]).toMatchObject({
      active: false,
      winner: 'ana',
      currentPrice: 120,
    })
    expect(changeAdminRows(rows, { type: 'deleted', itemId: 1 })).toEqual([])
    expect(changeAdminRows(rows, { type: 'update', itemId: 1, amount: 90 })[0]).toBe(rows[0])
    expect(changeAdminRows(rows, { type: 'bid', itemId: 7, amount: 90 })).toBe(rows)
  })
})
