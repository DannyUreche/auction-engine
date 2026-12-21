import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router'
import { api, formatPrice } from '../api.js'
import { useAuth } from '../auth.jsx'
import { convert, formatAmount, useFx } from '../fx.js'
import { useWallet } from '../wallet.js'
import { Icon } from '../components/icons.jsx'
import ItemImage from '../components/ItemImage.jsx'
import { launchConfetti } from '../confetti.js'
import { dealFor, saveDeal } from './demoDeals.js'
import ActionButtons from '../components/ActionButtons.jsx'
import { scrollPageTo } from '../pageScroll.js'

// Buyer-seller chat with price offers, "Cumpara" checkout and the order with the seller's balance (docs/IDEI.md, sections
// 1 and 4). Built like a phone app (owner, 2026-12-11): every screen fills the phone with its own top bar and the main
// action fixed at the bottom, so nothing has to be scrolled to. Still simulated in the browser: the seller answers
// automatically and nothing is sent or paid; one grey line in the chat says so.

const SCREENS = ['mesaje', 'cumpara', 'comanda']

const DELIVERY = [
  { id: 'curier', label: 'Curier la adresa', note: '1-2 zile lucratoare', price: 20 },
  { id: 'easybox', label: 'Easybox / locker', note: 'alegi lockerul pe harta', price: 15 },
  { id: 'personal', label: 'Predare personala', note: 'va intalniti in acelasi oras', price: 0 },
]

// Buyer protection = 2 RON + 5% (to be confirmed, see docs/IDEI.md)
const protection = (price) => Math.round((2 + price * 0.05) * 100) / 100
// the simulated seller accepts an offer from this share of the price
const ACCEPT_FROM = 0.85

export default function ChatPayDemo() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const asked = { plata: 'cumpara', obiect: 'mesaje' }[params.get('ecran')] ?? params.get('ecran') // older links
  const screen = SCREENS.includes(asked) ? asked : 'mesaje'
  const itemId = params.get('item')
  const [item, setItem] = useState(null)
  const [deal, setDeal] = useState(null) // price agreed in the chat (RON)
  const [order, setOrder] = useState(null)

  useEffect(() => {
    const load = itemId
      ? api(`/items/${itemId}`, { auth: false })
      : api('/items/search?size=48', { auth: false }).then(
          (r) => r.items.find((i) => i.imageUrl && i.buyNowPrice) ?? r.items.find((i) => i.imageUrl) ?? r.items[0],
        )
    load
      .then((found) => {
        setItem(found)
        setDeal(found ? dealFor(found.id) : null)
      })
      .catch(() => setItem(false))
  }, [itemId])

  // a new screen is a new history entry, so the phone's back button goes back one screen
  const go = (id) => {
    setParams((p) => (p.set('ecran', id), p))
    scrollPageTo(0)
  }
  const back = (fallback) => (window.history.state?.idx > 0 ? navigate(-1) : navigate(fallback))

  if (item === null) return <p className="text-slate-500">Se incarca...</p>
  if (!item) return <p className="text-slate-500">Anuntul nu mai exista.</p>

  const buyPrice = deal ?? (item.buyNowPrice && item.active !== false ? Number(item.buyNowPrice) : null)

  if (screen === 'cumpara' && buyPrice)
    return (
      <BuyScreen
        item={item}
        price={buyPrice}
        fromOffer={deal != null}
        order={order}
        onPaid={setOrder}
        onNext={() => go('comanda')}
        onBack={() => back(`/demo/chat-plata?item=${item.id}&ecran=mesaje`)}
      />
    )
  if (screen === 'comanda')
    return <OrderScreen item={item} order={order ?? sampleOrder(buyPrice ?? Number(item.currentPrice))} onBack={() => navigate('/ofertele-mele')} />
  return (
    <ChatScreen
      item={item}
      buyPrice={buyPrice}
      deal={deal}
      onAgreed={(amount) => {
        saveDeal(item.id, amount)
        setDeal(amount)
        setOrder(null)
      }}
      onBuy={() => go('cumpara')}
      onBack={() => back('/ofertele-mele')}
    />
  )
}

function sampleOrder(price) {
  const fee = protection(price)
  return { price, fee, shipping: DELIVERY[0].price, delivery: DELIVERY[0], method: 'card', total: price + fee + DELIVERY[0].price }
}

/* ---------- the app-like frame: top bar, scrolling middle, fixed bottom ---------- */

// Phones: covers the whole screen (also the site's header and bottom bar), like a chat in a phone app.
// sm and up: a tall card in the page.
// phones: the screen covers the whole page like an app screen (site header and bottom bar included); it goes to
// <body> because a parent with a transform/blur would trap a fixed element under the header
const PHONE = '(max-width: 639px)'
const subscribePhone = (change) => {
  const query = matchMedia(PHONE)
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}
const usePhone = () => useSyncExternalStore(subscribePhone, () => matchMedia(PHONE).matches)

function Shell(props) {
  const phone = usePhone()
  useEffect(() => {
    if (!phone) return
    // on phones the page scrolls inside .page-scroll (src/pageScroll.js), so lock that box as well as the body
    const boxes = [document.body, document.querySelector('.page-scroll')].filter(Boolean)
    const before = boxes.map((box) => box.style.overflow)
    boxes.forEach((box) => (box.style.overflow = 'hidden'))
    return () => boxes.forEach((box, i) => (box.style.overflow = before[i]))
  }, [phone])
  return phone ? createPortal(<ShellBody {...props} />, document.body) : <ShellBody {...props} />
}

function ShellBody({ onBack, title, subtitle, image, action, children, bottom }) {
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-slate-50 sm:relative sm:inset-auto sm:z-auto sm:mx-auto sm:h-[80vh] sm:max-w-2xl sm:overflow-hidden sm:rounded-3xl sm:bg-slate-50 sm:shadow-xl sm:ring-1 sm:ring-slate-200">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-2 pt-[env(safe-area-inset-top)] sm:bg-transparent">
        <button onClick={onBack} aria-label="Inapoi" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-2xl text-slate-700 hover:bg-slate-100">
          ‹
        </button>
        {image}
        <div className="min-w-0 flex-1 py-2.5">
          <p className="truncate font-semibold text-slate-900">{title}</p>
          {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0 pr-1">{action}</div>}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      {bottom && <div className="border-t border-slate-200 bg-white px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:bg-transparent">{bottom}</div>}
    </div>
  )
}

/* ---------- chat with price offers in the same timeline ---------- */

const STARTERS = ['Mai e disponibil?', 'In ce stare este?', 'Cand il poti trimite?']

function sellerAnswer(text) {
  const t = text.toLowerCase()
  if (/disponibil|available/.test(t)) return 'Buna! Da, e inca disponibil.'
  if (/stare|defect|zgarieturi|condition/.test(t)) return 'E in stare foarte buna, fara defecte. Pot sa-ti trimit si alte poze.'
  if (/trimit|livr|curier|easybox|send|ship/.test(t)) return 'Il pot trimite chiar maine, prin curier sau easybox.'
  return 'Sigur! Intreaba-ma orice despre el.'
}

function ChatScreen({ item, buyPrice, deal, onAgreed, onBuy, onBack }) {
  const { user } = useAuth()
  const fx = useFx()
  const ecb = fx?.sources?.find((s) => s.id === 'ecb') ?? fx?.sources?.[0]
  const listPrice = Number(item.buyNowPrice ?? item.currentPrice)
  const seller = item.seller?.username ?? 'vanzator'
  // offers are typed in the buyer's currency and kept in RON, the currency of the payment
  const currency = user?.currency && user.currency !== 'RON' && convert(ecb, 1, user.currency, 'RON') ? user.currency : 'RON'
  const toMine = (ron) => (currency === 'RON' ? ron : convert(ecb, ron, 'RON', currency))
  const toRon = (value) => (currency === 'RON' ? value : convert(ecb, value, currency, 'RON'))
  const show = (ron) => (currency === 'RON' ? formatPrice(ron) : `${formatAmount(toMine(ron), currency)} ${currency}`)

  const [entries, setEntries] = useState([])
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  // "Fa o oferta" on the item page opens the chat with the offer panel ready (?oferta=1)
  const [offering, setOffering] = useState(() => new URLSearchParams(window.location.search).get('oferta') === '1')
  const [amount, setAmount] = useState('')
  const end = useRef(null)
  useEffect(() => {
    // braces: newer Chrome returns a promise from scrollIntoView, which React would take for a clean-up
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [entries, typing])

  const add = (entry) => setEntries((list) => [...list, { id: Date.now() + Math.random(), at: now(), ...entry }])
  function reply(fn, delay = 1600) {
    setTyping(true)
    setTimeout(() => {
      setTyping(false)
      fn()
    }, delay)
  }

  function send(message) {
    const clean = message.trim()
    if (!clean) return
    add({ from: 'me', text: clean })
    setText('')
    reply(() => add({ from: 'seller', text: sellerAnswer(clean) }))
  }

  function makeOffer(event) {
    event.preventDefault()
    const typed = Number(String(amount).replace(',', '.'))
    const ron = Math.round((toRon(typed) ?? 0) * 100) / 100
    if (!(ron > 0)) return
    const id = Date.now()
    add({ id, from: 'me', offer: { ron, typed, typedIn: currency, status: 'PENDING' } })
    setAmount('')
    setOffering(false)
    const floor = Math.ceil((listPrice * ACCEPT_FROM) / 5) * 5
    reply(() => {
      const accepted = ron >= listPrice * ACCEPT_FROM
      setEntries((list) => list.map((e) => (e.id === id ? { ...e, offer: { ...e.offer, status: accepted ? 'ACCEPTED' : 'REJECTED' } } : e)))
      add({
        from: 'seller',
        text: accepted
          ? `Accept oferta de ${formatPrice(ron)}. O poti cumpara acum la pretul asta.`
          : `Imi pare rau, ${formatPrice(ron)} e prea putin. Sub ${formatPrice(floor)} nu pot sa-l dau.`,
      })
      if (accepted) {
        launchConfetti()
        onAgreed(ron)
      }
    }, 2200)
  }

  const quick = [0.95, 0.9, 0.85].map((share) => {
    const mine = toMine(listPrice * share)
    return mine == null ? null : Math.floor(mine)
  })
  const typedRon = amount && currency !== 'RON' ? toRon(Number(amount.replace(',', '.'))) : null

  return (
    <Shell
      onBack={onBack}
      image={<ItemImage item={item} small className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-indigo-100" />}
      title={seller}
      subtitle={`${item.name} · ${show(listPrice)}`}
      bottom={
        <>
          {offering && (
            <form onSubmit={makeOffer} className="mb-2.5 animate-fade-up rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-slate-900">Fa o oferta</p>
                <button type="button" onClick={() => setOffering(false)} aria-label="Inchide" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-200">
                  ✕
                </button>
              </div>
              <p className="text-xs text-slate-500">Pretul: {show(listPrice)}</p>
              <div className="mt-2 flex gap-1.5">
                {quick.map(
                  (value, i) =>
                    value != null && (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setAmount(String(value))}
                        className={`flex-1 rounded-full px-2 py-1.5 text-xs font-semibold ring-1 ${String(value) === amount ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 ring-slate-300'}`}
                      >
                        {formatAmount(value, currency)} {currency}
                      </button>
                    ),
                )}
              </div>
              <div className="mt-2 flex gap-2">
                <div className="flex min-w-0 flex-1 items-center rounded-xl bg-white ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-indigo-500">
                  <input
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    inputMode="decimal"
                    autoFocus
                    placeholder="Suma"
                    aria-label="Suma oferita"
                    className="min-w-0 flex-1 rounded-xl bg-transparent px-3 py-2.5 outline-none"
                  />
                  <span className="pr-3 text-sm font-semibold text-slate-500">{currency}</span>
                </div>
                <button className="rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-40" disabled={!amount}>
                  Trimite oferta
                </button>
              </div>
              {typedRon != null && <p className="mt-1 text-xs text-slate-500">≈ {formatPrice(typedRon)}</p>}
            </form>
          )}
          {!offering && (
            <div className="mb-2.5">
              {/* the same buttons as at the bottom of the listing: Cumpara once there is a buy-now price or an accepted offer */}
              <ActionButtons
                offer={{ label: 'Fa o oferta', onClick: () => setOffering(true) }}
                bid={!buyPrice && item.active !== false && item.auctionType !== 'DUTCH' && { label: 'Liciteaza', to: `/demo/pagina-obiect?item=${item.id}&liciteaza=1` }}
                buy={buyPrice && { label: 'Cumpara', onClick: onBuy }}
              />
            </div>
          )}
          {entries.length === 0 && !offering && (
            <div className="mb-2 flex gap-1.5 overflow-x-auto">
              {STARTERS.map((starter) => (
                <button key={starter} onClick={() => send(starter)} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
                  {starter}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault()
              send(text)
            }}
            className="flex items-center gap-2"
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Mesaj..."
              aria-label="Mesaj"
              className="h-11 min-w-0 flex-1 rounded-full bg-white px-4 ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button aria-label="Trimite" disabled={!text.trim()} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-indigo-600 text-lg text-white disabled:opacity-40">
              ➤
            </button>
          </form>
        </>
      }
    >
      <div className="space-y-2 p-3">
        <div className="mx-auto flex max-w-xs flex-col items-center gap-2 py-4 text-center">
          <ItemImage item={item} small className="h-20 w-20 rounded-2xl object-cover" />
          <p className="font-semibold text-slate-900">{item.name}</p>
          <p className="text-sm text-slate-500">
            {show(listPrice)} · {seller}
          </p>
          <p className="text-xs text-slate-400">Previzualizare: vanzatorul raspunde automat, mesajele nu ajung inca la el.</p>
        </div>
        {deal && entries.length === 0 && (
          <p className="mx-auto w-fit rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
            Vanzatorul a acceptat oferta ta de {formatPrice(deal)}
          </p>
        )}
        {entries.map((entry) =>
          entry.offer ? (
            <OfferBubble key={entry.id} offer={entry.offer} at={entry.at} show={show} />
          ) : (
            <Bubble key={entry.id} mine={entry.from === 'me'} at={entry.at}>
              {entry.text}
            </Bubble>
          ),
        )}
        {typing && (
          <div className="flex w-fit gap-1 rounded-2xl bg-white px-3 py-2.5 ring-1 ring-slate-200" aria-label="Scrie...">
            {[0, 150, 300].map((d) => (
              <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${d}ms` }} />
            ))}
          </div>
        )}
        <div ref={end} />
      </div>
    </Shell>
  )
}

const STATUS = {
  PENDING: ['Asteapta raspuns', 'bg-white/20 text-white'],
  ACCEPTED: ['Acceptata', 'bg-emerald-400 text-emerald-950'],
  REJECTED: ['Refuzata', 'bg-white/20 text-white'],
}

// an offer is a card in the conversation; once accepted, "Cumpara" at the bottom buys at that price
function OfferBubble({ offer, at, show }) {
  const [label, tone] = STATUS[offer.status]
  const refused = offer.status === 'REJECTED'
  // offer-note / offer-pill: the card turns yellow in the yellow look, where galben.css darkens these
  const note = refused ? '' : 'offer-note'
  return (
    <div className="flex justify-end">
      <div className={`stay-dark w-60 rounded-3xl rounded-br-md p-4 text-white shadow-md ${refused ? 'bg-slate-500' : 'bg-gradient-to-br from-indigo-600 to-violet-600'}`}>
        <p className={`text-xs text-indigo-100 ${note}`}>Oferta ta · {at}</p>
        <p className={`mt-0.5 text-2xl font-extrabold ${refused ? 'line-through opacity-80' : ''}`}>{show(offer.ron)}</p>
        {offer.typedIn !== 'RON' && <p className={`text-xs text-indigo-100 ${note}`}>= {formatPrice(offer.ron)}</p>}
        <span className={`mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${tone} ${offer.status === 'PENDING' ? 'offer-pill' : ''}`}>{label}</span>
      </div>
    </div>
  )
}

function Bubble({ mine, at, children }) {
  return (
    <div className={`flex ${mine ? 'justify-end' : ''}`}>
      <div className={`max-w-[78%] rounded-3xl px-4 py-2 text-[15px] ${mine ? 'rounded-br-md bg-indigo-600 text-white' : 'rounded-bl-md bg-white text-slate-800 ring-1 ring-slate-200'}`}>
        {children}
        <span className={`ml-2 text-[10px] ${mine ? 'text-white/80' : 'text-slate-400'}`}>
          {at}
          {mine && ' ✓✓'}
        </span>
      </div>
    </div>
  )
}

/* ---------- Cumpara: delivery, payment, summary; the button stays at the bottom ---------- */

function BuyScreen({ item, price, fromOffer, order, onPaid, onNext, onBack }) {
  const { user } = useAuth()
  const { wallet } = useWallet(user)
  const [delivery, setDelivery] = useState(DELIVERY[0])
  const [method, setMethod] = useState('card')
  const [paying, setPaying] = useState(false)
  const fee = protection(price)
  const total = price + fee + delivery.price
  const available = Number(wallet?.available ?? 0)
  const paid = order != null

  function pay() {
    setPaying(true)
    setTimeout(() => {
      setPaying(false)
      launchConfetti()
      onPaid({ price, fee, shipping: delivery.price, delivery, method, total })
    }, 1400)
  }

  return (
    <Shell
      onBack={onBack}
      title="Cumpara"
      subtitle={item.name}
      bottom={
        paid ? (
          // after buying: Next, in the middle, leads to the order and the balance (owner, 2026-12-11)
          <div className="flex justify-center">
            <button onClick={onNext} className="flex animate-fade-up flex-col items-center rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-12 py-2 text-white shadow-lg">
              <span className="text-base font-bold">Next ›</span>
              <span className="text-xs text-emerald-50">Comanda si soldul</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate-500">Total</p>
              <p className="text-lg font-extrabold text-slate-900">{formatPrice(total)}</p>
            </div>
            <button onClick={pay} disabled={paying} className="h-12 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-8 font-semibold text-white shadow-md disabled:opacity-60">
              {paying ? 'Se proceseaza...' : 'Cumpara'}
            </button>
          </div>
        )
      }
    >
      <div className="space-y-3 p-3">
        {paid && (
          <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-center font-semibold text-emerald-800 ring-1 ring-emerald-200">
            ✓ Ai cumparat obiectul! Apasa Next ca sa vezi comanda.
          </p>
        )}
        <div className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-slate-200">
          <ItemImage item={item} small className="h-16 w-16 rounded-xl object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-slate-900">{item.name}</p>
            <p className="text-sm text-slate-500">{fromOffer ? 'Pretul acceptat in chat' : 'Pret de cumparare imediata'}</p>
            <p className="font-bold text-slate-900">{formatPrice(price)}</p>
          </div>
        </div>

        <Group title="Livrare">
          {DELIVERY.map((d) => (
            <Choice key={d.id} selected={delivery.id === d.id} disabled={paid} onClick={() => setDelivery(d)} title={d.label} note={d.note} value={d.price ? formatPrice(d.price) : 'Gratuit'} />
          ))}
        </Group>
        {delivery.id !== 'personal' && (
          <Group title={delivery.id === 'easybox' ? 'Lockerul' : 'Adresa'}>
            <div className="flex items-center gap-3 px-4 py-3">
              <Icon name="pin" size={20} />
              <p className="min-w-0 flex-1 text-sm text-slate-700">{delivery.id === 'easybox' ? 'Alegi lockerul cel mai apropiat' : 'Adresa ta de livrare'}</p>
              <span className="text-sm font-semibold text-indigo-700">Schimba</span>
            </div>
          </Group>
        )}
        <Group title="Plata">
          {[
            ['card', 'Card', 'Visa •••• 4242'],
            ['sold', 'Din sold', wallet ? `${formatPrice(available)} disponibil` : 'se incarca soldul...'],
            ['mixt', 'Sold + card', 'intai soldul, restul cu cardul'],
          ].map(([id, label, note]) => (
            <Choice key={id} selected={method === id} disabled={paid || (id === 'sold' && (!wallet || available < total))} onClick={() => setMethod(id)} title={label} note={note} />
          ))}
        </Group>
        <Group title="Sumar">
          <div className="space-y-1.5 px-4 py-3">
            <Row label="Pretul obiectului" value={formatPrice(price)} />
            <Row label="Protectia cumparatorului (2 RON + 5%)" value={formatPrice(fee)} />
            <Row label="Livrare" value={delivery.price ? formatPrice(delivery.price) : 'Gratuit'} />
            <div className="border-t border-slate-100 pt-1.5">
              <Row label={<b>Total</b>} value={<b>{formatPrice(total)}</b>} />
            </div>
          </div>
        </Group>
        <p className="flex gap-2 px-1 pb-2 text-xs text-teal-800">
          <Icon name="shield" size={16} mono /> Banii stau la noi pana confirmi ca ai primit obiectul. Daca nu ajunge sau nu e ca in descriere, iti dam banii
          inapoi.
        </p>
      </div>
    </Shell>
  )
}

/* ---------- the order and the seller's balance; the next step is the button at the bottom ---------- */

const STEPS = [
  ['Platit', 'Banii sunt in siguranta la noi'],
  ['Expediat', 'Vanzatorul are 5 zile lucratoare'],
  ['Livrat', 'Curierul a confirmat livrarea'],
  ['Verificare 48 h', 'Totul e in regula?'],
  ['Finalizat', 'Vanzatorul a primit banii'],
]

function OrderScreen({ item, order, onBack }) {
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
  const button = 'h-12 flex-1 rounded-2xl px-4 font-semibold'
  const next = {
    0: ['Simuleaza: vanzatorul expediaza', () => setStep(1)],
    1: ['Simuleaza: coletul e livrat', () => setStep(2)],
    2: ['Am primit coletul', () => setStep(3)],
  }[step]

  return (
    <Shell
      onBack={onBack}
      title="Comanda si soldul"
      subtitle={item.name}
      image={<ItemImage item={item} small className="h-10 w-10 shrink-0 rounded-xl object-cover" />}
      bottom={
        problem ? (
          <button onClick={() => setProblem(false)} className={`${button} w-full bg-white text-slate-700 ring-1 ring-slate-300`}>
            Anuleaza reclamatia
          </button>
        ) : step === 3 ? (
          <div className="flex gap-2">
            <button onClick={() => setProblem(true)} className={`${button} bg-white text-rose-700 ring-1 ring-rose-300`}>
              Am o problema
            </button>
            <button onClick={() => setStep(4)} className={`${button} bg-emerald-600 text-white`}>
              Totul e in regula
            </button>
          </div>
        ) : step === 4 ? (
          <button onClick={onBack} className={`${button} w-full bg-indigo-600 text-white`}>
            Inapoi la ofertele mele
          </button>
        ) : (
          <button onClick={next[1]} className={`${button} w-full bg-indigo-600 text-white`}>
            {next[0]}
          </button>
        )
      }
    >
      <div className="space-y-3 p-3">
        <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
          <p className="text-sm text-slate-500">
            {formatPrice(order.total)} · {order.delivery.label}
          </p>
          <ol className="mt-3">
            {STEPS.map(([title, note], i) => {
              const done = i < step || (i === 4 && step === 4)
              const current = i === step && step < 4
              return (
                <li key={title} className="relative flex gap-3 pb-4 last:pb-0">
                  {i < STEPS.length - 1 && <span className={`absolute top-7 left-[13px] h-full w-0.5 ${i < step ? 'bg-emerald-500' : 'bg-slate-200'}`} />}
                  <span
                    className={`relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${done ? 'bg-emerald-500 text-white' : current ? 'bg-indigo-600 text-white ring-4 ring-indigo-100' : 'bg-slate-200 text-slate-500'}`}
                  >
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
          {problem && (
            <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200">
              Ai raportat o problema: banii raman blocati pana se rezolva. Vanzatorul poate propune un retur, altfel decide un administrator.
            </p>
          )}
          {step === 4 && <p className="mt-3 text-sm font-semibold text-emerald-700">Comanda e finalizata. Lasa o recenzie vanzatorului!</p>}
        </div>

        <div className="stay-dark space-y-2 rounded-2xl bg-slate-900 p-4 text-white">
          <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Soldul vanzatorului ({item.seller?.username})</p>
          <div className="grid grid-cols-2 gap-2">
            <Balance label="In asteptare" value={pending} tone="text-amber-300" />
            <Balance label="Disponibil" value={available} tone="text-emerald-300" />
          </div>
          <p className="text-xs text-slate-400">
            Vanzatorul primeste 100% din pret dupa confirmarea ta sau dupa 48 h. Protectia de {formatPrice(order.fee)} o platesti tu.
          </p>
        </div>
      </div>
    </Shell>
  )
}

/* ---------- small pieces ---------- */

function Group({ title, children }) {
  return (
    <section>
      <h2 className="px-1 pb-1 text-xs font-bold tracking-wide text-slate-500 uppercase">{title}</h2>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">{children}</div>
    </section>
  )
}

function Choice({ selected, disabled, onClick, title, note, value }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={selected} className="flex w-full items-center gap-3 px-4 py-3 text-left disabled:opacity-50">
      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ring-2 ${selected ? 'ring-indigo-600' : 'ring-slate-300'}`}>
        {selected && <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        {note && <span className="block text-xs text-slate-500">{note}</span>}
      </span>
      {value && <span className="text-sm font-bold text-slate-900">{value}</span>}
    </button>
  )
}

function Balance({ label, value, tone }) {
  return (
    <div className="rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
      <p className="text-xs text-slate-300">{label}</p>
      <p className={`text-xl font-extrabold ${tone}`}>{formatPrice(value)}</p>
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm text-slate-700">
      <span>{label}</span>
      <span className="text-slate-900">{value}</span>
    </div>
  )
}

const now = () => new Date().toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })
