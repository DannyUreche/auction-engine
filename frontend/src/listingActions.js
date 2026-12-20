import { parseDate } from './api.js'

// What you can do on a listing right now: the dots on its card (components/ActionDots.jsx; owner 2026-12-20). They
// follow the buttons at the bottom of the listing page and the server's rules (OfferService, BidService):
// - offer: a classic auction nobody bid on yet (after a bid only a sole bidder may still negotiate, which a list
//   can't tell)
// - bid: every running classic auction
// - buy: a Dutch auction, or a buy-now price that the bids haven't reached
// null for a listing that ended, hasn't started yet or is your own.
export function listingActions(item, userId, now = Date.now()) {
  if (!item?.active) return null
  if (item.startTime && parseDate(item.startTime).getTime() > now) return null
  if (item.endTime && parseDate(item.endTime).getTime() <= now) return null
  if (userId != null && item.seller?.id === userId) return null
  const dutch = item.auctionType === 'DUTCH'
  const price = Number(item.currentPrice)
  return {
    offer: !dutch && !(price > Number(item.startPrice)),
    bid: !dutch,
    buy: dutch || (item.buyNowPrice != null && price < Number(item.buyNowPrice)),
  }
}
