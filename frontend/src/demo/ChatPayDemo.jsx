import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router'
import { api, formatPrice } from '../api.js'
import { convert, formatAmount, useFx } from '../fx.js'
import { Icon } from '../components/icons.jsx'
import ItemImage from '../components/ItemImage.jsx'
import { launchConfetti } from '../confetti.js'
import { dealFor, saveDeal } from './demoDeals.js'

// Clickable demo (docs/IDEI.md, sections 1 and 4): Vinted-style checkout + buyer-seller chat with an offers tab, all simulated in the
// browser on a real listing. Nothing here is sent to the server except reading the listing and the exchange rates.

const SCREENS = [
  { id: 'obiect', label: '1. Pagina obiectului' },
  { id: 'mesaje', label: '2. Chat + oferte' },
  { id: 'cumpara', label: '3. Cumpara' },
  { id: 'comanda', label: '4. Comanda si soldul' },
]

const DELIVERY = [
  { id: 'curier', label: 'Curier la adresa', note: '1-2 zile lucratoare', price: 20 },
  { id: 'easybox', label: 'Easybox / locker', note: 'alegi lockerul pe harta', price: 15 },
  { id: 'personal', label: 'Predare personala', note: 'va intalniti in acelasi oras', price: 0 },
]

// Buyer protection = 2 RON + 5% (to be confirmed, see docs/IDEI.md)
const protection = (price) => Math.round((2 + price * 0.05) * 100) / 100

const BUYER = { name: 'andrei_m', currency: 'EUR', country: 'Germania' }

export default function ChatPayDemo() {
  const [params, setParams] = useSearchParams()
  const asked = params.get('ecran') === 'plata' ? 'cumpara' : params.get('ecran') // old links said "plata"
  const screen = SCREENS.some((s) => s.id === asked) ? asked : 'obiect'
  const go = (id) => {
    setParams((p) => (p.set('ecran', id), p), { replace: true })
    window.scrollTo({ top: 0 })
  }
  const [item, setItem] = useState(null)
  const [deal, setDeal] = useState(null) // agreed price (RON) from the offers tab
  const [order, setOrder] = useState(null)

  useEffect(() => {
    const id = params.get('item')
    const load = id
      ? api(`/items/${id}`, { auth: false })
      : api('/items/search?size=48', { auth: false }).then(
          (r) => r.items.find((i) => i.imageUrl && i.buyNowPrice) ?? r.items.find((i) => i.imageUrl) ?? r.items[0],
        )
    load
      .then((found) => {
        setItem(found)
        // a price agreed earlier in the chat (kept in this browser for "Ofertele mele")
        setDeal(found ? dealFor(found.id) : null)
      })
      .catch(() => setItem(false))
  }, [params])

  if (item === null) return <p className="text-slate-500">Se incarca anuntul pentru demo...</p>
  if (!item) return <p className="text-slate-500">Nu am gasit niciun anunt activ pentru demo. Genereaza date demo din Admin.</p>

  const price = deal ?? Number(item.buyNowPrice ?? item.currentPrice)

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-amber-100 to-orange-100 p-4 ring-1 ring-amber-300">
        <p className="text-sm font-bold text-amber-900">DEMO · Plata ca pe Vinted + chat vanzator - cumparator</p>
        <p className="mt-1 text-xs text-amber-900/80">
          Totul e simulat in browser pe un anunt real; nu se trimite nimic si nu se misca bani. Vanzatorul raspunde
          automat dupa cateva secunde: accepta o oferta de cel putin 85% din pret si o refuza pe una mai mica.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SCREENS.map((s) => (
            <button
              key={s.id}
              onClick={() => go(s.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                screen === s.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 ring-1 ring-amber-300 hover:bg-amber-50'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {screen === 'obiect' && <ItemScreen item={item} price={price} onChat={() => go('mesaje')} onBuy={() => go('cumpara')} />}
      {screen === 'mesaje' && (
        <InboxScreen
          item={item}
          onAgreed={(amount) => {
            saveDeal(item.id, amount)
            setDeal(amount)
            setOrder(null)
          }}
          onBuy={() => go('cumpara')}
        />
      )}
      {screen === 'cumpara' && <CheckoutScreen item={item} price={price} fromOffer={deal != null} paid={order != null} onPaid={setOrder} />}
      {/* after "Cumpara": Next, at the bottom in the middle, leads to the order and the balance (owner, 2026-12-11) */}
      {screen === 'cumpara' &&
        order &&
        createPortal(
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center sm:bottom-8">
          <button
            onClick={() => go('comanda')}
            className="pointer-events-auto flex animate-fade-up flex-col items-center rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-10 py-2.5 text-white shadow-xl ring-4 ring-white/70"
          >
            <span className="text-base font-bold">Next ›</span>
            <span className="text-xs text-emerald-50">Comanda si soldul</span>
          </button>
        </div>,
          document.body,
        )}
      {screen === 'comanda' && <OrderScreen item={item} order={order ?? sampleOrder(price)} onRestart={() => (setDeal(null), setOrder(null), go('obiect'))} />}
    </div>
  )
}

function sampleOrder(price) {
  const fee = protection(price)
  return { price, fee, shipping: DELIVERY[0].price, delivery: DELIVERY[0], method: 'card', total: price + fee + DELIVERY[0].price }
}

/* ---------- 1. Item page ---------- */

function ItemScreen({ item, price, onChat, onBuy }) {
  const fee = protection(price)
  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
      <div className="aspect-[4/3] overflow-hidden rounded-2xl bg-white/80 ring-1 ring-slate-200">
        <ItemImage item={item} full className="h-full w-full object-cover" />
      </div>
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">{item.name}</h1>
        <div className="rounded-2xl bg-white/80 p-5 ring-1 ring-slate-200">
          <p className="text-sm text-slate-500">Cumpara acum</p>
          <p className="text-3xl font-extrabold text-slate-900">{formatPrice(price)}</p>
          <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700">
            <Icon name="shield" size={16} mono /> {formatPrice(price + fee)} cu protectia cumparatorului
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <button onClick={onBuy} className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-md">
              Cumpara acum
            </button>
            <button onClick={onChat} className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50">
              <Icon name="chat" size={18} /> Scrie vanzatorului
            </button>
          </div>
          <button onClick={onChat} className="mt-2 w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">
            Fa o oferta de pret
          </button>
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-white/80 p-4 ring-1 ring-slate-200">
          <Avatar name={item.seller?.username ?? 'vanzator'} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-slate-900">{item.seller?.username}</p>
            <p className="text-xs text-slate-500">Raspunde de obicei in ~1 ora · ★ 4,9 (23)</p>
          </div>
          <button onClick={onChat} className="rounded-lg bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100">
            Mesaj
          </button>
        </div>
        <ul className="space-y-2 rounded-2xl bg-teal-50 p-4 text-sm text-teal-900 ring-1 ring-teal-200">
          <li className="flex gap-2"><Icon name="shield" size={18} mono /> Banii stau la noi pana confirmi ca ai primit obiectul.</li>
          <li className="flex gap-2"><Icon name="hourglass" size={18} mono /> Ai 48 h dupa livrare sa verifici; altfel te rambursam.</li>
          <li className="flex gap-2"><Icon name="coins" size={18} mono /> Vanzatorul primeste 100% din pret, fara comision.</li>
        </ul>
      </div>
    </div>
  )
}

/* ---------- 2. Inbox: conversations + chat with an offers tab ---------- */

function InboxScreen({ item, onAgreed, onBuy }) {
  const seller = item.seller?.username ?? 'vanzator'
  const [open, setOpen] = useState(true) // phones: list or conversation
  const [as, setAs] = useState('buyer') // whose eyes we look through
  const conversations = [
    { id: 1, user: seller, item, last: 'Buna! Mai e disponibil?', unread: 0, active: true },
    { id: 2, user: 'ioana.vinde', item: { name: 'Geaca de iarna The North Face' }, last: 'Ti-am trimis AWB-ul', unread: 2 },
    { id: 3, user: 'colectii_vechi', item: { name: 'Aparat foto Zenit E' }, last: 'Oferta: 240 RON', unread: 1 },
  ]
  return (
    <div className="overflow-hidden rounded-2xl bg-white/80 ring-1 ring-slate-200">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Icon name="chat" size={22} /> Mesaje
        </h1>
        <div className="flex rounded-full bg-slate-100 p-0.5 text-xs font-semibold">
          {[
            ['buyer', `Cumparator (${BUYER.currency})`],
            ['seller', 'Vanzator (RON)'],
          ].map(([id, label]) => (
            <button key={id} onClick={() => setAs(id)} className={`rounded-full px-3 py-1.5 ${as === id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid md:grid-cols-[280px_1fr]">
        <ul className={`border-r border-slate-200 ${open ? 'hidden md:block' : ''}`}>
          {conversations.map((c) => (
            <li key={c.id}>
              <button
                onClick={() => c.active && setOpen(true)}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 ${c.active ? 'bg-indigo-50/70' : ''}`}
              >
                <Avatar name={as === 'seller' && c.active ? BUYER.name : c.user} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">{as === 'seller' && c.active ? BUYER.name : c.user}</span>
                  <span className="block truncate text-xs text-slate-500">{c.item.name}</span>
                  <span className="block truncate text-xs text-slate-600">{c.last}</span>
                </span>
                {c.unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white">{c.unread}</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className={open ? '' : 'hidden md:block'}>
          <Conversation item={item} seller={seller} as={as} onBack={() => setOpen(false)} onAgreed={onAgreed} onBuy={onBuy} />
        </div>
      </div>
    </div>
  )
}

function Conversation({ item, seller, as, onBack, onAgreed, onBuy }) {
  const fx = useFx()
  const ecb = fx?.sources?.find((s) => s.id === 'ecb') ?? fx?.sources?.[0]
  const listPrice = Number(item.buyNowPrice ?? item.currentPrice)
  const [tab, setTab] = useState('chat')
  const [typing, setTyping] = useState(false)
  const [text, setText] = useState('')
  const [messages, setMessages] = useState([
    { from: 'buyer', text: 'Buna! Mai e disponibil?', at: '10:02' },
    { from: 'seller', text: 'Buna! Da, e disponibil si in stare foarte buna.', at: '10:05' },
  ])
  const [offers, setOffers] = useState([])
  const [amount, setAmount] = useState('')
  const end = useRef(null)
  useEffect(() => {
    // braces: newer Chrome returns a promise from scrollIntoView, which React would take for a clean-up
    end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [messages, offers, typing, tab])

  const me = as
  const myCurrency = me === 'buyer' ? BUYER.currency : 'RON'
  const toMine = (ron) => (myCurrency === 'RON' ? ron : convert(ecb, ron, 'RON', myCurrency))
  const toRon = (value) => (myCurrency === 'RON' ? value : convert(ecb, value, myCurrency, 'RON'))
  const rate = convert(ecb, 1, 'EUR', 'RON')
  const show = (ron) => `${formatAmount(toMine(ron), myCurrency)} ${myCurrency}`

  function reply(fn, delay = 1600) {
    setTyping(true)
    setTimeout(() => {
      setTyping(false)
      fn()
    }, delay)
  }

  function send(event) {
    event.preventDefault()
    if (!text.trim()) return
    setMessages((m) => [...m, { from: me, text: text.trim(), at: now() }])
    setText('')
    if (me === 'buyer')
      reply(() => setMessages((m) => [...m, { from: 'seller', text: 'Sigur! Pot sa-l trimit maine prin curier sau easybox.', at: now() }]))
  }

  function makeOffer(event) {
    event.preventDefault()
    const typed = Number(String(amount).replace(',', '.'))
    const ron = toRon(typed)
    if (!ron || ron <= 0) return
    const offer = { id: Date.now(), by: me, ron: Math.round(ron * 100) / 100, typed, typedIn: myCurrency, status: 'PENDING', at: now() }
    setOffers((o) => [...o, offer])
    setMessages((m) => [...m, { from: me, offerId: offer.id, at: offer.at }])
    setAmount('')
    if (me !== 'buyer') return
    // the simulated seller: accepts from 85% of the price, refuses below
    const floor = Math.ceil((listPrice * 0.85) / 5) * 5
    reply(() => {
      const accepted = ron >= listPrice * 0.85
      setOffers((list) => list.map((o) => (o.id === offer.id ? { ...o, status: accepted ? 'ACCEPTED' : 'REJECTED' } : o)))
      setMessages((m) => [
        ...m,
        {
          from: 'seller',
          text: accepted
            ? `Accept oferta de ${formatPrice(offer.ron)}. O poti cumpara acum la pretul asta.`
            : `Imi pare rau, ${formatPrice(offer.ron)} e prea putin. Sub ${formatPrice(floor)} nu pot sa-l dau.`,
          at: now(),
        },
      ])
      if (accepted) {
        launchConfetti()
        onAgreed(offer.ron)
      }
    }, 2200)
  }

  // the other side's offer: accept or refuse it, which also shows up as a message
  function answer(id, status) {
    const offer = offers.find((o) => o.id === id)
    setOffers((list) => list.map((o) => (o.id === id ? { ...o, status } : o)))
    setMessages((m) => [...m, { from: me, text: `${status === 'ACCEPTED' ? 'Am acceptat' : 'Am refuzat'} oferta de ${formatPrice(offer.ron)}.`, at: now() }])
    if (status === 'ACCEPTED') {
      launchConfetti()
      onAgreed(offer.ron)
    }
  }

  const other = me === 'buyer' ? seller : BUYER.name
  const pending = offers.filter((o) => o.status === 'PENDING').length

  return (
    <div className="flex h-[560px] flex-col">
      <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
        <button onClick={onBack} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 md:hidden" aria-label="Inapoi la conversatii">
          ‹
        </button>
        <ItemImage item={item} className="h-11 w-11 rounded-lg object-cover" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900">{other}</p>
          <p className="truncate text-xs text-slate-500">
            {item.name} · {show(listPrice)}
          </p>
        </div>
      </div>
      <div className="flex gap-1 border-b border-slate-200 px-3 pt-2 text-sm font-semibold">
        {[
          ['chat', 'Mesaje'],
          ['oferte', `Oferte${pending ? ` (${pending})` : ''}`],
        ].map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`rounded-t-lg px-4 py-2 ${tab === id ? 'bg-indigo-50 text-indigo-700 ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-800'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto bg-slate-50/60 p-4">
        {tab === 'chat' &&
          messages.map((m, i) => {
            const offer = m.offerId && offers.find((o) => o.id === m.offerId)
            return offer ? (
              <OfferCard key={i} offer={offer} me={me} show={show} onAnswer={answer} onBuy={onBuy} />
            ) : (
              <Bubble key={i} mine={m.from === me} at={m.at}>
                {m.text}
              </Bubble>
            )
          })}
        {tab === 'oferte' && (
          <>
            <p className="rounded-xl bg-white p-3 text-xs text-slate-600 ring-1 ring-slate-200">
              Ofertele se scriu in moneda ta si se pastreaza in RON (moneda platii). Curs BCE: 1 EUR = {rate ? formatAmount(rate, 'RON') : '…'} RON.
              {me === 'buyer' ? ' Tu vezi in EUR, vanzatorul vede in RON.' : ' Tu vezi in RON, cumparatorul vede in EUR.'}
            </p>
            {offers.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Nicio oferta inca. Trimite prima oferta mai jos.</p>}
            {offers.map((o) => (
              <OfferCard key={o.id} offer={o} me={me} show={show} onAnswer={answer} onBuy={onBuy} />
            ))}
          </>
        )}
        {typing && (
          <div className="flex w-fit gap-1 rounded-2xl bg-white px-3 py-2.5 ring-1 ring-slate-200">
            {[0, 150, 300].map((d) => (
              <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${d}ms` }} />
            ))}
          </div>
        )}
        <div ref={end} />
      </div>

      {tab === 'chat' ? (
        <form onSubmit={send} className="flex gap-2 border-t border-slate-200 p-3">
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Scrie un mesaj..." className="min-w-0 flex-1 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-slate-300 outline-none focus:ring-indigo-500" />
          <button type="button" onClick={() => setTab('oferte')} className="rounded-xl bg-white px-3 text-sm font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50">
            Oferta
          </button>
          <button className="rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white">Trimite</button>
        </form>
      ) : (
        <form onSubmit={makeOffer} className="flex flex-wrap items-center gap-2 border-t border-slate-200 p-3">
          <div className="flex min-w-0 flex-1 items-center rounded-xl bg-white ring-1 ring-slate-300 focus-within:ring-indigo-500">
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder={`Oferta ta in ${myCurrency}`} className="min-w-0 flex-1 rounded-xl bg-transparent px-3 py-2.5 text-sm outline-none" />
            <span className="pr-3 text-sm font-semibold text-slate-500">{myCurrency}</span>
          </div>
          {amount && myCurrency !== 'RON' && toRon(Number(amount.replace(',', '.'))) && (
            <span className="text-xs text-slate-500">≈ {formatAmount(toRon(Number(amount.replace(',', '.'))), 'RON')} RON</span>
          )}
          <button className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white">Trimite oferta</button>
        </form>
      )}
    </div>
  )
}

const STATUS = {
  PENDING: ['In asteptare', 'bg-amber-100 text-amber-800'],
  COUNTERED: ['Contraoferta primita', 'bg-slate-100 text-slate-600'],
  ACCEPTED: ['Acceptata', 'bg-emerald-100 text-emerald-800'],
  REJECTED: ['Refuzata', 'bg-rose-100 text-rose-800'],
}

function OfferCard({ offer, me, show, onAnswer, onBuy }) {
  const mine = offer.by === me
  const [label, tone] = STATUS[offer.status]
  return (
    <div className={`max-w-sm rounded-2xl p-4 ring-1 ${mine ? 'ml-auto bg-indigo-600 text-white ring-indigo-600' : 'bg-white ring-slate-200'}`}>
      <p className={`text-xs ${mine ? 'text-indigo-100' : 'text-slate-500'}`}>{mine ? 'Oferta ta' : offer.by === 'seller' ? 'Contraoferta vanzatorului' : 'Oferta cumparatorului'} · {offer.at}</p>
      <p className="mt-1 text-2xl font-extrabold">{show(offer.ron)}</p>
      {offer.typedIn !== 'RON' && <p className={`text-xs ${mine ? 'text-indigo-100' : 'text-slate-500'}`}>scrisa ca {formatAmount(offer.typed, offer.typedIn)} {offer.typedIn} = {formatAmount(offer.ron, 'RON')} RON</p>}
      <span className={`mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
      {!mine && offer.status === 'PENDING' && (
        <div className="mt-3 flex gap-2">
          <button onClick={() => onAnswer(offer.id, 'ACCEPTED')} className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white">
            Accept
          </button>
          <button onClick={() => onAnswer(offer.id, 'REJECTED')} className="flex-1 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300">
            Refuz
          </button>
        </div>
      )}
      {me === 'buyer' && offer.status === 'ACCEPTED' && (
        <button onClick={onBuy} className={`mt-3 w-full rounded-lg px-3 py-2 text-sm font-semibold ${mine ? 'bg-white text-indigo-700' : 'bg-indigo-600 text-white'}`}>
          Cumpara la {show(offer.ron)}
        </button>
      )}
    </div>
  )
}

function Bubble({ mine, at, children }) {
  return (
    <div className={`flex ${mine ? 'justify-end' : ''}`}>
      <div className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm ${mine ? 'rounded-br-md bg-indigo-600 text-white' : 'rounded-bl-md bg-white text-slate-800 ring-1 ring-slate-200'}`}>
        {children}
        <span className={`ml-2 text-[10px] ${mine ? 'text-indigo-100' : 'text-slate-400'}`}>{at}{mine && ' ✓✓'}</span>
      </div>
    </div>
  )
}

/* ---------- 3. Checkout ---------- */

function CheckoutScreen({ item, price, fromOffer, paid, onPaid }) {
  const [delivery, setDelivery] = useState(DELIVERY[0])
  const [method, setMethod] = useState('card')
  const [paying, setPaying] = useState(false)
  const fee = protection(price)
  const total = price + fee + delivery.price
  const wallet = 300
  const fromWallet = method === 'mixt' ? Math.min(wallet, total) : method === 'sold' ? total : 0

  function pay() {
    setPaying(true)
    setTimeout(() => {
      setPaying(false)
      launchConfetti()
      onPaid({ price, fee, shipping: delivery.price, delivery, method, total })
    }, 1400)
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Cumpara</h1>
        <Section title="Obiectul">
          <div className="flex items-center gap-3">
            <ItemImage item={item} className="h-16 w-16 rounded-xl object-cover" />
            <div>
              <p className="font-semibold text-slate-900">{item.name}</p>
              <p className="text-sm text-slate-500">
                {fromOffer ? 'Pret negociat in chat' : 'Cumpara acum'} · vanzator {item.seller?.username}
              </p>
            </div>
          </div>
        </Section>
        <Section title="Livrare">
          <div className="grid gap-2 sm:grid-cols-3">
            {DELIVERY.map((d) => (
              <button key={d.id} onClick={() => setDelivery(d)} className={`rounded-xl p-3 text-left ring-1 transition ${delivery.id === d.id ? 'bg-indigo-50 ring-2 ring-indigo-500' : 'bg-white ring-slate-200 hover:ring-slate-300'}`}>
                <p className="text-sm font-semibold text-slate-900">{d.label}</p>
                <p className="text-xs text-slate-500">{d.note}</p>
                <p className="mt-1 text-sm font-bold text-slate-900">{d.price ? formatPrice(d.price) : 'Gratuit'}</p>
              </button>
            ))}
          </div>
          {delivery.id !== 'personal' && (
            <div className="mt-3 rounded-xl bg-white p-3 text-sm ring-1 ring-slate-200">
              <p className="font-semibold text-slate-900">{delivery.id === 'easybox' ? 'Easybox Iulius Mall, Suceava' : 'Andrei M., Str. Universitatii 13, Suceava'}</p>
              <button className="text-xs font-semibold text-indigo-700">Schimba</button>
            </div>
          )}
        </Section>
        <Section title="Plata">
          <div className="grid gap-2 sm:grid-cols-3">
            {[
              ['card', 'Card', 'Visa •••• 4242'],
              ['sold', 'Din sold', `${formatPrice(wallet)} disponibil`],
              ['mixt', 'Sold + card', 'intai soldul, restul cu cardul'],
            ].map(([id, label, note]) => (
              <button key={id} disabled={id === 'sold' && wallet < total} onClick={() => setMethod(id)} className={`rounded-xl p-3 text-left ring-1 transition disabled:opacity-40 ${method === id ? 'bg-indigo-50 ring-2 ring-indigo-500' : 'bg-white ring-slate-200 hover:ring-slate-300'}`}>
                <p className="text-sm font-semibold text-slate-900">{label}</p>
                <p className="text-xs text-slate-500">{note}</p>
              </button>
            ))}
          </div>
        </Section>
      </div>

      <aside className="h-fit space-y-3 rounded-2xl bg-white/80 p-5 ring-1 ring-slate-200 lg:sticky lg:top-24">
        <h2 className="font-bold text-slate-900">Sumar</h2>
        <Row label="Pretul obiectului" value={formatPrice(price)} />
        <Row label={<span className="inline-flex items-center gap-1">Protectia cumparatorului <Icon name="shield" size={14} mono /></span>} value={formatPrice(fee)} hint="2 RON + 5%" />
        <Row label={`Livrare (${delivery.label.toLowerCase()})`} value={delivery.price ? formatPrice(delivery.price) : 'Gratuit'} />
        <div className="border-t border-slate-200 pt-3">
          <Row label={<b>Total</b>} value={<b className="text-lg">{formatPrice(total)}</b>} />
          {fromWallet > 0 && method === 'mixt' && <p className="mt-1 text-xs text-slate-500">{formatPrice(fromWallet)} din sold + {formatPrice(total - fromWallet)} cu cardul</p>}
        </div>
        {paid ? (
          <p className="rounded-xl bg-emerald-50 px-4 py-3 text-center text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">
            ✓ Ai cumparat obiectul. Apasa Next ca sa vezi comanda.
          </p>
        ) : (
          <button onClick={pay} disabled={paying} className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-md disabled:opacity-60">
            {paying ? 'Se proceseaza plata...' : `Cumpara · ${formatPrice(total)}`}
          </button>
        )}
        <p className="flex gap-2 text-xs text-teal-800">
          <Icon name="shield" size={16} mono /> Banii stau in siguranta pana confirmi ca totul e in regula. Daca obiectul nu ajunge sau nu e ca in
          descriere, iti dam banii inapoi.
        </p>
      </aside>
    </div>
  )
}

/* ---------- 4. Order timeline + seller balance ---------- */

const STEPS = [
  ['Platit', 'Banii sunt in siguranta la noi'],
  ['Expediat', 'Vanzatorul are 5 zile lucratoare'],
  ['Livrat', 'Curierul a confirmat livrarea'],
  ['Verificare 48 h', 'Totul e in regula?'],
  ['Finalizat', 'Vanzatorul a primit banii'],
]

function OrderScreen({ item, order, onRestart }) {
  const [step, setStep] = useState(0)
  const [problem, setProblem] = useState(false)
  const [hours, setHours] = useState(48)
  useEffect(() => {
    if (step !== 3 || problem) return
    const timer = setInterval(() => setHours((h) => Math.max(0, h - 1)), 120)
    return () => clearInterval(timer)
  }, [step, problem])
  useEffect(() => {
    if (step === 3 && hours === 0 && !problem) setStep(4)
  }, [hours, step, problem])
  useEffect(() => {
    if (step === 4) launchConfetti()
  }, [step])

  const pending = step < 4 && !problem ? order.price : 0
  const available = step === 4 ? order.price : 0

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4 rounded-2xl bg-white/80 p-5 ring-1 ring-slate-200">
        <div className="flex items-center gap-3">
          <ItemImage item={item} className="h-14 w-14 rounded-xl object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-slate-900">{item.name}</p>
            <p className="text-sm text-slate-500">
              Comanda #4821 · {formatPrice(order.total)} · {order.delivery.label}
            </p>
          </div>
        </div>
        <ol className="space-y-0">
          {STEPS.map(([title, note], i) => {
            const done = i < step || (i === 4 && step === 4)
            const current = i === step && step < 4
            return (
              <li key={title} className="relative flex gap-3 pb-5 last:pb-0">
                {i < STEPS.length - 1 && <span className={`absolute top-7 left-[13px] h-full w-0.5 ${i < step ? 'bg-emerald-500' : 'bg-slate-200'}`} />}
                <span className={`relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${done ? 'bg-emerald-500 text-white' : current ? 'bg-indigo-600 text-white ring-4 ring-indigo-100' : 'bg-slate-200 text-slate-500'}`}>
                  {done ? '✓' : i + 1}
                </span>
                <div>
                  <p className="font-semibold text-slate-900">{title}</p>
                  <p className="text-sm text-slate-500">
                    {i === 1 && step >= 1 ? 'Sameday · AWB 1ONB2483917' : i === 3 && step === 3 && !problem ? `Mai ai ${hours} h sa verifici coletul` : note}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>

        {problem ? (
          <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-900 ring-1 ring-rose-200">
            <p className="font-semibold">Ai raportat o problema</p>
            <p className="mt-1">Banii raman blocati. Adaugi poze si descrierea; vanzatorul poate propune un retur, altfel decide un administrator.</p>
            <button onClick={() => setProblem(false)} className="mt-2 text-xs font-semibold text-rose-800 underline">Anuleaza (demo)</button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
            {step === 0 && <DemoAction onClick={() => setStep(1)}>Simuleaza: vanzatorul expediaza</DemoAction>}
            {step === 1 && <DemoAction onClick={() => setStep(2)}>Simuleaza: coletul e livrat</DemoAction>}
            {step === 2 && <DemoAction onClick={() => setStep(3)}>Am primit coletul</DemoAction>}
            {step === 3 && (
              <>
                <button onClick={() => setStep(4)} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white">Totul e in regula</button>
                <button onClick={() => setProblem(true)} className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-rose-700 ring-1 ring-rose-300">Am o problema</button>
              </>
            )}
            {step === 4 && (
              <>
                <p className="w-full text-sm font-semibold text-emerald-700">Comanda e finalizata. Lasa o recenzie vanzatorului!</p>
                <DemoAction onClick={onRestart}>Ia demo-ul de la capat</DemoAction>
              </>
            )}
          </div>
        )}
      </div>

      <aside className="h-fit space-y-3 rounded-2xl bg-slate-900 p-5 text-white stay-dark lg:sticky lg:top-24">
        <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Asa vede vanzatorul ({item.seller?.username})</p>
        <Balance label="Sold in asteptare" value={pending} note="se elibereaza dupa confirmare sau 48 h" tone="text-amber-300" />
        <Balance label="Sold disponibil" value={available} note="100% din pret, fara comision" tone="text-emerald-300" />
        <button disabled={!available} className="w-full rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 disabled:opacity-40">
          Retrage in contul bancar
        </button>
        <p className="text-xs text-slate-400">Retragerea cere o singura data verificarea identitatii (Stripe). Protectia de {formatPrice(order.fee)} o plateste cumparatorul.</p>
      </aside>
    </div>
  )
}

/* ---------- small pieces ---------- */

function Balance({ label, value, note, tone }) {
  return (
    <div className="rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
      <p className="text-sm text-slate-300">{label}</p>
      <p className={`text-2xl font-extrabold ${tone}`}>{formatPrice(value)}</p>
      <p className="text-xs text-slate-400">{note}</p>
    </div>
  )
}

function DemoAction({ onClick, children }) {
  return (
    <button onClick={onClick} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white">
      {children}
    </button>
  )
}

function Section({ title, children }) {
  return (
    <section className="rounded-2xl bg-white/80 p-5 ring-1 ring-slate-200">
      <h2 className="mb-3 font-bold text-slate-900">{title}</h2>
      {children}
    </section>
  )
}

function Row({ label, value, hint }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm text-slate-700">
      <span>
        {label}
        {hint && <span className="ml-1 text-xs text-slate-400">({hint})</span>}
      </span>
      <span className="text-slate-900">{value}</span>
    </div>
  )
}

export function Avatar({ name }) {
  const hue = useMemo(() => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0), [name])
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: `hsl(${hue} 65% 50%)` }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}

const now = () => new Date().toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })
