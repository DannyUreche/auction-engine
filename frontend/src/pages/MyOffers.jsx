import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, formatPrice, parseDate } from '../api.js'
import Countdown from '../components/Countdown.jsx'
import { Icon } from '../components/icons.jsx'
import ItemImage from '../components/ItemImage.jsx'
import { Alert, Badge, EmptyState, Loading } from '../components/ui.jsx'
import { isItemChange, useAuctionEvents } from '../events.jsx'
import { throttle } from '../throttle.js'
import { changeWatched } from '../liveListings.js'
import { useAuth } from '../auth.jsx'
import { loadDeals } from '../demo/demoDeals.js'

// "Ofertele mele" (owner, 2026-12-11; replaces the "Chat" tab): the running auctions I bid on or sent the seller a
// private offer for (owner 2026-12-20: an offer alone didn't show up here), each with
// 1. Chat - messages and price offers to the seller, and
// 2. Cumpara - only when the listing has a buy-now price or the seller accepted my offer.
// Chat and Cumpara still open the clickable demo (docs/IDEI.md, sections 1 and 4): nothing is sent or paid there.
// A private offer itself is real: the row says where it stands and opens it on the listing (answer, withdraw).

const OPEN = ['PENDING', 'COUNTERED']

export default function MyOffers() {
  const { user } = useAuth()
  const [bids, setBids] = useState(null)
  const [offers, setOffers] = useState(null)
  const [error, setError] = useState('')
  const [deals] = useState(() => loadDeals())

  const [reload] = useState(() =>
    throttle(
      () =>
        api('/bids/my')
          .then(setBids)
          .catch((err) => setError(err.message)),
      3000,
    ),
  )
  // my private offers (at most 50, only running listings): a small answer, asked again when the seller answers
  const [reloadOffers] = useState(() =>
    throttle(
      () =>
        api('/offers/mine')
          .then(setOffers)
          .catch(() => setOffers([])),
      3000,
    ),
  )
  useEffect(() => {
    reload()
    reloadOffers()
  }, [reload, reloadOffers])

  // A live bid or closing on one of these listings changes its row in place (price, end, leader); only my own new
  // bid asks for my bids again. Reloading all my bids with their listings on every bid of a busy auction cost the
  // free database's transfer every 3 s while this page was open. A reply to my offer comes as my notification; a bid
  // on a listing where my offer is open may have ended it.
  useAuctionEvents((event) => {
    if (event.type === 'notification') {
      if (event.username === user?.username) reloadOffers()
      return
    }
    const listed = (list) => list?.some((entry) => entry.item.id === event.itemId)
    if (!isItemChange(event) || !(listed(bids) || listed(offers))) return
    if (event.type === 'bid' && offers?.some((offer) => offer.item.id === event.itemId && OPEN.includes(offer.status))) reloadOffers()
    if (event.type === 'bid' && event.username === user?.username) {
      reload()
      return
    }
    const patch = (list) =>
      list?.flatMap((entry) => {
        if (entry.item.id !== event.itemId) return [entry]
        const [item] = changeWatched([entry.item], event)
        return item ? [{ ...entry, item }] : []
      }) ?? list
    setBids(patch)
    setOffers(patch)
  })

  if (error) return <Alert>{error}</Alert>
  if (!bids || !offers) return <Loading />

  // one row per running listing: my highest bid on it and my latest private offer, the latest activity first
  const byItem = new Map()
  const rowOf = (item, at) => {
    const row = byItem.get(item.id) ?? { item, mine: null, offer: null, at: 0 }
    row.at = Math.max(row.at, parseDate(at).getTime() || 0)
    byItem.set(item.id, row)
    return row
  }
  for (const bid of bids) {
    if (!bid.item.active) continue
    const row = rowOf(bid.item, bid.createdAt)
    row.mine = Math.max(row.mine ?? 0, Number(bid.amount))
  }
  for (const offer of offers) {
    if (!offer.item.active) continue
    const row = rowOf(offer.item, offer.respondedAt ?? offer.createdAt)
    row.offer ??= offer // newest first: the first one is where the negotiation stands
  }
  const rows = [...byItem.values()].sort((a, b) => b.at - a.at)

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900">
          <Icon name="gavel" size={26} /> Ofertele mele
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Licitatiile active la care ai licitat sau ai trimis o oferta privata. Scrie vanzatorului sau trimite-i o oferta de pret;
          „Cumpara” apare cand anuntul are pret de cumparare imediata sau cand vanzatorul ti-a acceptat oferta.
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="Nu ai oferte la niciun anunt activ">
          <Link to="/cauta" className="font-semibold text-indigo-600 hover:text-indigo-500">
            Cauta ceva care iti place
          </Link>
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {rows.map(({ item, mine, offer }) => (
            <OfferRow key={item.id} item={item} mine={mine} offer={offer} deal={Number(deals[item.id]) || null} />
          ))}
        </ul>
      )}
    </div>
  )
}

function OfferRow({ item, mine, offer, deal }) {
  const leading = mine != null && mine >= Number(item.currentPrice)
  const buyPrice = deal ?? (item.buyNowAvailable ? Number(item.buyNowPrice) : null)
  const demo = `/demo/chat-plata?item=${item.id}&ecran=`
  return (
    <li className="rounded-2xl bg-white/80 p-3 ring-1 ring-slate-200 sm:p-4">
      <div className="flex gap-3">
        <Link to={`/items/${item.id}`} className="shrink-0">
          <ItemImage item={item} small className="h-20 w-20 rounded-xl object-cover sm:h-24 sm:w-24" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link to={`/items/${item.id}`} className="line-clamp-2 font-semibold text-slate-900 hover:text-indigo-700">
            {item.name}
          </Link>
          <p className="mt-0.5 text-xs text-slate-500">vanzator {item.seller?.username}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-bold text-slate-900">{formatPrice(item.currentPrice)}</span>
            {mine != null && (
              <>
                <Badge tone={leading ? 'green' : 'red'}>{leading ? 'Conduci' : 'Depasita'}</Badge>
                <span className="text-xs text-slate-500">ai licitat {formatPrice(mine)}</span>
              </>
            )}
          </div>
          {offer && <PrivateOffer offer={offer} item={item} />}
          <div className="mt-1 text-xs text-slate-500">
            <Countdown endTime={item.endTime} active={item.active} startTime={item.startTime} />
          </div>
        </div>
      </div>
      <div className={`mt-3 grid gap-2 ${buyPrice ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <Link
          to={`${demo}mesaje`}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-slate-300 hover:bg-slate-50"
        >
          <Icon name="chat" size={18} /> Chat
        </Link>
        {buyPrice && (
          <Link
            to={`${demo}cumpara`}
            className="flex flex-col items-center justify-center rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 text-white shadow-md"
          >
            <span className="text-sm font-semibold">Cumpara</span>
            <span className="buy-price text-xs font-medium text-white">{formatPrice(buyPrice)}</span>
          </Link>
        )}
      </div>
      {deal && <p className="mt-2 text-xs font-medium text-emerald-700">Vanzatorul a acceptat oferta ta de {formatPrice(deal)}.</p>}
    </li>
  )
}

const OFFER_STATUS = {
  PENDING: ['amber', 'Asteapta raspunsul'],
  COUNTERED: ['indigo', 'Contraoferta'],
  REJECTED: ['red', 'Refuzata'],
  WITHDRAWN: ['gray', 'Retrasa'],
  EXPIRED: ['gray', 'Expirata'],
}

// Where my private offer stands; an open one opens on the listing, where I can answer a counter-offer or withdraw it
function PrivateOffer({ offer, item }) {
  const [tone, label] = OFFER_STATUS[offer.status] ?? ['gray', offer.status]
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
      <span>
        oferta privata <b className="text-slate-900">{formatPrice(offer.amount)}</b>
      </span>
      <Badge tone={tone}>{label}</Badge>
      {offer.status === 'COUNTERED' && (
        <span>
          vanzatorul cere <b className="text-slate-900">{formatPrice(offer.counterAmount)}</b>
        </span>
      )}
      {OPEN.includes(offer.status) && (
        <Link to={`/items/${item.id}`} state={{ preview: item, sheet: 'offer' }} className="font-semibold text-indigo-700 hover:underline">
          {offer.status === 'COUNTERED' ? 'Raspunde' : 'Vezi oferta'} ›
        </Link>
      )}
    </div>
  )
}
