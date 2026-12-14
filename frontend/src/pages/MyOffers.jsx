import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, formatPrice } from '../api.js'
import Countdown from '../components/Countdown.jsx'
import { Icon } from '../components/icons.jsx'
import ItemImage from '../components/ItemImage.jsx'
import { Alert, Badge, EmptyState, Loading } from '../components/ui.jsx'
import { isItemChange, useAuctionEvents } from '../events.jsx'
import { throttle } from '../throttle.js'
import { changeWatched } from '../liveListings.js'
import { useAuth } from '../auth.jsx'
import { loadDeals } from '../demo/demoDeals.js'

// "Ofertele mele" (owner, 2026-12-11; replaces the "Chat" tab): the running auctions I bid on, each with
// 1. Chat - messages and price offers to the seller, and
// 2. Cumpara - only when the listing has a buy-now price or the seller accepted my offer.
// Chat and Cumpara still open the clickable demo (docs/IDEI.md, sections 1 and 4): nothing is sent or paid there.

export default function MyOffers() {
  const { user } = useAuth()
  const [bids, setBids] = useState(null)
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
  useEffect(() => {
    reload()
  }, [reload])

  // A live bid or closing on one of these listings changes its row in place (price, end, leader); only my own new
  // bid asks for the list again. Reloading all my bids with their listings on every bid of a busy auction cost the
  // free database's transfer every 3 s while this page was open.
  useAuctionEvents((event) => {
    if (!isItemChange(event) || !bids?.some((bid) => bid.item.id === event.itemId)) return
    if (event.type === 'bid' && event.username === user?.username) {
      reload()
      return
    }
    setBids((current) =>
      current?.flatMap((bid) => {
        if (bid.item.id !== event.itemId) return [bid]
        const [item] = changeWatched([bid.item], event)
        return item ? [{ ...bid, item }] : []
      }),
    )
  })

  if (error) return <Alert>{error}</Alert>
  if (!bids) return <Loading />

  // one row per running listing: my highest bid on it
  const rows = []
  for (const bid of bids) {
    if (!bid.item.active) continue
    const row = rows.find((r) => r.item.id === bid.item.id)
    if (!row) rows.push({ item: bid.item, mine: Number(bid.amount) })
    else row.mine = Math.max(row.mine, Number(bid.amount))
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900">
          <Icon name="gavel" size={26} /> Ofertele mele
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Licitatiile active la care ai licitat. Scrie vanzatorului sau trimite-i o oferta de pret; „Cumpara” apare cand anuntul
          are pret de cumparare imediata sau cand vanzatorul ti-a acceptat oferta.
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="Nu licitezi acum la niciun anunt activ">
          <Link to="/cauta" className="font-semibold text-indigo-600 hover:text-indigo-500">
            Cauta ceva care iti place
          </Link>
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {rows.map(({ item, mine }) => (
            <OfferRow key={item.id} item={item} mine={mine} deal={Number(deals[item.id]) || null} />
          ))}
        </ul>
      )}
    </div>
  )
}

function OfferRow({ item, mine, deal }) {
  const leading = mine >= Number(item.currentPrice)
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
            <Badge tone={leading ? 'green' : 'red'}>{leading ? 'Conduci' : 'Depasita'}</Badge>
            <span className="text-xs text-slate-500">oferta ta {formatPrice(mine)}</span>
          </div>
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
            <span className="text-xs font-medium text-white">{formatPrice(buyPrice)}</span>
          </Link>
        )}
      </div>
      {deal && <p className="mt-2 text-xs font-medium text-emerald-700">Vanzatorul a acceptat oferta ta de {formatPrice(deal)}.</p>}
    </li>
  )
}
