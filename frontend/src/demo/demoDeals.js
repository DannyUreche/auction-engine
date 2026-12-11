// Prices agreed in the chat demo (seller accepted the buyer's offer, or the buyer accepted a counter-offer), kept per
// listing in this browser so "Ofertele mele" can show "Cumpara" for them. Nothing is sent to the server.

const KEY = 'demoDeals'

export function loadDeals(storage = globalThis.localStorage) {
  try {
    const deals = JSON.parse(storage?.getItem(KEY) ?? '{}')
    return deals && typeof deals === 'object' && !Array.isArray(deals) ? deals : {}
  } catch {
    return {}
  }
}

export function dealFor(itemId, storage) {
  const amount = Number(loadDeals(storage)[itemId])
  return amount > 0 ? amount : null
}

export function saveDeal(itemId, amount, storage = globalThis.localStorage) {
  const deals = { ...loadDeals(storage), [itemId]: amount }
  try {
    storage?.setItem(KEY, JSON.stringify(deals))
  } catch {
    // private mode / full storage: the deal just isn't remembered
  }
  return deals
}
