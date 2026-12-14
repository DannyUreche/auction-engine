// Lists of listings changed in place by live events, instead of asked for again: every open tab asking for its
// whole list after each bid (or each Dutch price drop) cost the free database's monthly transfer for every tab.

// A running listing after a bid (or a Dutch price drop): the new price, the end time an anti-sniping bid moved, and
// whether buy now is still possible (Item.isBuyNowAvailable: on a classic auction only while the price is under the
// buy-now price; a Dutch auction can be bought while it runs)
function withPrice(item, event) {
  return {
    ...item,
    currentPrice: event.amount,
    endTime: event.endTime ?? item.endTime,
    buyNowAvailable:
      Boolean(item.buyNowAvailable) &&
      (item.auctionType === 'DUTCH' || (item.buyNowPrice != null && Number(event.amount) < Number(item.buyNowPrice))),
  }
}

// The running auctions of a page (home, carousel): the same array when the item isn't in it (nothing re-renders),
// without it once it closed or was deleted, otherwise with the new price
export function changeListings(list, event) {
  if (!list?.some((item) => item.id === event.itemId)) return list
  if (event.type === 'closed' || event.type === 'deleted') return list.filter((item) => item.id !== event.itemId)
  if (event.amount == null) return list
  return list.map((item) => (item.id === event.itemId ? withPrice(item, event) : item))
}

// The watchlist keeps the auctions that ended (with their result): a closing marks the item ended, sold to the
// winner at the final price or without bids; a deleted item leaves it
export function changeWatched(list, event) {
  if (!list?.some((item) => item.id === event.itemId)) return list
  if (event.type === 'deleted') return list.filter((item) => item.id !== event.itemId)
  if (event.type === 'closed') {
    return list.map((item) =>
      item.id !== event.itemId
        ? item
        : {
            ...item,
            active: false,
            buyNowAvailable: false,
            currentPrice: event.amount ?? item.currentPrice,
            winner: event.username ? { username: event.username } : null,
          },
    )
  }
  if (event.amount == null) return list
  return list.map((item) => (item.id === event.itemId ? withPrice(item, event) : item))
}

// A row of the admin items table (AdminDtos.ItemRow: the winner is a username) after a live event
export function changeAdminRows(rows, event) {
  if (!rows?.some((row) => row.id === event.itemId)) return rows
  if (event.type === 'deleted') return rows.filter((row) => row.id !== event.itemId)
  return rows.map((row) => {
    if (row.id !== event.itemId) return row
    if (event.type === 'closed') return { ...row, active: false, winner: event.username ?? null, currentPrice: event.amount ?? row.currentPrice }
    if (event.type === 'bid') return { ...row, currentPrice: event.amount, bidsCount: row.bidsCount + 1, endTime: event.endTime ?? row.endTime }
    return row
  })
}
