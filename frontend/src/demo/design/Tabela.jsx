import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLiveConnection } from '../../events.jsx'
import { useNow } from '../../components/Countdown.jsx'
import { convert, useFx } from '../../fx.js'
import { FlapRow } from './Flaps.jsx'
import { Left, Photo, useFresh } from './parts.jsx'
import { amount, clockOf, closesAt, countOf, flapText, lotNumber, msLeft, paddleOf } from './format.js'

// Variant 1, "Tabela": the split-flap board above an auction room's rostrum. It always shows the lot that got the
// latest bid (the room follows the action), its price in RON, EUR and USD at the BNR rate, the paddle that leads and
// the time left; when a bid arrives the flaps turn. Black is the room, yellow is what the board says: money and time.

// Left text at the start of the row, right text at its end
function spread(left, right, cells) {
  const room = cells - left.length - right.length
  return room >= 1 ? left + ' '.repeat(room) + right : `${left} ${right}`.slice(0, cells)
}

// A title over two board rows, broken between words where it can be
function titleRows(title, first, second) {
  const words = title.split(' ')
  let one = ''
  while (words.length && `${one} ${words[0]}`.trim().length <= first) one = `${one} ${words.shift()}`.trim()
  if (!one) one = words.shift().slice(0, first)
  let two = words.join(' ')
  if (two.length > second) {
    const cut = two.slice(0, second + 1)
    two = cut.includes(' ') ? cut.slice(0, cut.lastIndexOf(' ')) : two.slice(0, second)
  }
  return [one, two]
}

function boardTime(item, now, closed) {
  if (closed) return closed.winner ? 'ADJUDECAT' : 'NEVANDUT'
  const ms = msLeft(item, now)
  if (ms <= 0) return 'SE INCHIDE'
  const total = Math.floor(ms / 1000)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const two = (value) => String(value).padStart(2, '0')
  if (days > 0) return `${days}Z ${two(hours)}H`
  if (hours > 0) return `${hours}H ${two(minutes)}M`
  return `${two(minutes)}:${two(total % 60)}`
}

function boardRows(item, cells, { now, closed, paddle, rates }) {
  const price = Number(closed?.amount ?? item.currentPrice)
  const eur = rates ? amount(convert(rates, price, 'RON', 'EUR')) : '-'
  const usd = rates ? amount(convert(rates, price, 'RON', 'USD')) : '-'
  const time = boardTime(item, now, closed)
  const who = paddle ? `PALETA ${paddle}` : closed ? 'FARA OFERTE' : `MINIM ${amount(item.minimumBid)}`
  const lot = `LOT ${lotNumber(item.id)}`
  const title = flapText(item.name)
  if (cells >= 24) {
    const [one, two] = titleRows(title, cells - lot.length - 1, cells)
    const money =
      cells >= 32
        ? `${`RON ${amount(price)}`.padEnd(11)}${`EUR ${eur}`.padEnd(11)}USD ${usd}`
        : spread(`RON ${amount(price)}`, `EUR ${eur}`, cells)
    return [`${lot} ${one}`, two, money, spread(who, time, cells)]
  }
  const [one, two] = titleRows(title, cells, cells)
  const label = closed || msLeft(item, now) <= 0 ? '' : 'INCHIDE'
  const money = [spread('RON', amount(price), cells), spread('EUR', eur, cells)]
  const end = spread(label, time, cells)
  if (two) return [lot, one, two, ...money, end]
  // A one-row title leaves a row free: the paddle that leads, else the minimum next bid
  const leader = paddle
    ? spread('PALETA', String(paddle), cells)
    : closed
      ? 'FARA OFERTE'
      : spread('MINIM', amount(item.minimumBid), cells)
  return [lot, one, ...money, leader, end]
}

// How many cells a board row has: the board decides by its own width
function useCells(ref) {
  const [cells, setCells] = useState(24)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return undefined
    const measure = (width) => setCells(Math.max(12, Math.min(34, Math.floor(width / (width < 560 ? 23 : 31)))))
    measure(element.clientWidth)
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return cells
}

function Board({ lot, closed, paddle }) {
  const now = useNow()
  const fx = useFx()
  const rates = fx?.sources?.find((source) => source.id === 'bnr')
  const ref = useRef(null)
  const cells = useCells(ref)
  const rows = lot ? boardRows(lot, cells, { now, closed, paddle, rates }) : [spread('SALA SE DESCHIDE', '', cells)]
  const price = Number(closed?.amount ?? lot?.currentPrice)
  // what the screen reader hears; nothing before the first lot arrives
  const state = !lot
    ? ''
    : !closed
      ? `se inchide ${closesAt(lot.endTime, Date.now())}`
      : closed.winner
        ? 'adjudecat'
        : 'incheiat fara oferte'
  return (
    <div className="tb-board" ref={ref}>
      {rows.map((row, i) => (
        <FlapRow key={i} text={row} length={cells} delay={i * 90} />
      ))}
      {lot && (
        <p className="sr-only" aria-live="polite">
          {`Lot ${lot.id}, ${lot.name}, ${amount(price)} lei, ${state}`}
        </p>
      )}
    </div>
  )
}

function Calls({ calls }) {
  const fresh = useFresh(calls[0]?.id)
  return (
    <section className="tb-calls" aria-labelledby="tb-calls-title">
      <h2 id="tb-calls-title">Ultimele strigari</h2>
      {calls.length === 0 ? (
        <p className="tb-quiet">Nicio oferta inca. Prima strigare apare aici.</p>
      ) : (
        <ol>
          {calls.map((call) => (
            <li key={call.id} className={call.id === fresh ? 'is-fresh' : undefined}>
              <span className="tb-call-time">{clockOf(call.createdAt)}</span>
              <Link to={`/items/${call.item?.id}`} className="tb-call-lot">
                <span className="tb-call-no">Lot {lotNumber(call.item?.id)}</span> {call.item?.name}
              </Link>
              <span className="tb-call-amount">{amount(call.amount)} RON</span>
              <span className="tb-call-paddle">
                paleta {call.paddle ?? paddleOf(call.bidder?.username)}
                {call.simulated ? ', simulare' : ''}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

const LotCard = memo(function LotCard({ item, closed }) {
  const price = amount(closed?.amount ?? item.currentPrice)
  return (
    <li className="tb-lot">
      <Link to={`/items/${item.id}`}>
        <Photo item={item} className="tb-lot-photo" />
        <span className="tb-lot-no">Lot {lotNumber(item.id)}</span>
        <span className="tb-lot-name">{item.name}</span>
        <span className="tb-lot-price">
          <FlapRow text={price} length={price.length} className="mini" stagger={30} />
          <span className="sr-only">{price}</span> RON
        </span>
        {closed ? (
          <span className="tb-lot-time is-closed">{closed.winner ? 'Adjudecat' : 'Incheiat fara oferte'}</span>
        ) : (
          <Left item={item} className="tb-lot-time" />
        )}
      </Link>
    </li>
  )
})

const BidPanel = memo(function BidPanel({ lot, closed }) {
  const navigate = useNavigate()
  const [offer, setOffer] = useState('')
  const price = amount(closed?.amount ?? lot.currentPrice)
  return (
    <section className="tb-bid" aria-labelledby="tb-bid-title">
      <Photo item={lot} className="tb-bid-photo" />
      <div className="tb-bid-body">
        <p className="tb-bid-no">Lot {lotNumber(lot.id)}, pe tabela acum</p>
        <h2 id="tb-bid-title">{lot.name}</h2>
        <p className="tb-bid-price">
          <FlapRow text={price} length={price.length} className="mini" />
          <span className="sr-only">{price}</span> <span>RON</span>
        </p>
        {closed ? (
          <p className="tb-bid-closed">
            {closed.winner
              ? `Adjudecat pentru ${price} RON. Tabela trece la urmatorul lot.`
              : 'Licitatia s-a incheiat fara nicio oferta. Tabela trece la urmatorul lot.'}
          </p>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              navigate(`/items/${lot.id}`)
            }}
          >
            <label htmlFor="tb-offer">Oferta ta, in lei</label>
            <div className="tb-bid-row">
              <input
                id="tb-offer"
                inputMode="numeric"
                autoComplete="off"
                value={offer}
                onChange={(event) => setOffer(event.target.value.replace(/[^\d]/g, ''))}
                placeholder={amount(lot.minimumBid)}
              />
              <button type="submit">Liciteaza</button>
            </div>
            <p className="tb-bid-hint">
              Minim {amount(lot.minimumBid)} RON. O oferta in ultimele 2 minute prelungeste licitatia cu inca 2 minute.
            </p>
          </form>
        )}
      </div>
    </section>
  )
})

export default function Tabela({ data, stage }) {
  const connected = useLiveConnection()
  const [lotId, setLotId] = useState(null)
  const [extra, setExtra] = useState(null)
  const fromLists = lotId != null ? data.findItem(lotId) : null
  const lot = fromLists ?? (extra?.id === lotId ? extra : null) ?? data.ending?.[0] ?? null
  const closed = lot ? data.closed[lot.id] : null

  // The board follows the latest bid, wherever it is
  useEffect(() => {
    const event = data.last
    if (event?.type !== 'bid') return
    if (data.findItem(event.itemId)) setLotId(event.itemId)
    else
      data
        .loadItem(event.itemId)
        .then((item) => {
          setExtra({ ...item, currentPrice: event.amount })
          setLotId(item.id)
        })
        .catch(() => {})
    // only a new event moves the board
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.last])

  // After its moment on the board a closed lot gives way to the next one
  useEffect(() => {
    if (!closed) return undefined
    const timer = setTimeout(() => setLotId(null), 8500)
    return () => clearTimeout(timer)
  }, [closed])

  useEffect(() => {
    stage.current = () => lot
  })

  // The paddle that leads: from the lot's latest call; once closed, the winner's (none when nobody bid)
  const call = lot ? data.calls.find((entry) => entry.item?.id === lot.id) : null
  const callPaddle = call ? (call.paddle ?? paddleOf(call.bidder?.username)) : null
  const paddle = closed ? (closed.winner ? (callPaddle ?? paddleOf(closed.winner)) : null) : callPaddle
  const lots = (data.ending ?? []).filter((item) => item.id !== lot?.id).slice(0, 10)

  return (
    <div className="tb">
      <header className="tb-head">
        <Link to="/" className="tb-logo" aria-label="Licitatii.live, pagina principala">
          <FlapRow text="LICITATII" length={9} className="mini" stagger={45} />
          <span className="tb-logo-live">.live</span>
        </Link>
        <nav className="tb-nav" aria-label="Principal">
          <Link to="/cauta">Cauta</Link>
          <Link to="/sell">Vinde</Link>
          <Link to="/live">Live</Link>
          <Link to="/clasament">Clasament</Link>
        </nav>
        <Link to="/login" className="tb-login">
          Intra in cont
        </Link>
      </header>

      <main id="continut" className="tb-main">
        <section className="tb-room" aria-labelledby="tb-title">
          <div className="tb-room-head">
            <h1 id="tb-title">
              {data.stats ? `${countOf(data.stats.activeItems, 'lot', 'loturi')} in sala` : 'Sala de licitatii'}
            </h1>
            <p className="tb-lamp" data-on={connected}>
              {connected ? 'In direct' : 'Se conecteaza'}
            </p>
          </div>
          <div className="tb-room-grid">
            <Board lot={lot} closed={closed} paddle={paddle} />
            <Calls calls={data.calls.slice(0, 6)} />
          </div>
        </section>

        {lot && <BidPanel lot={lot} closed={closed} />}

        <section className="tb-section" aria-labelledby="tb-next-title">
          <h2 id="tb-next-title">Urmatoarele care se inchid</h2>
          {data.ending === null ? (
            <p className="tb-quiet">Se incarca loturile...</p>
          ) : lots.length === 0 ? (
            <p className="tb-quiet">Nu se inchide nimic in curand. Pune tu un obiect la licitatie din Vinde.</p>
          ) : (
            <ul className="tb-grid">
              {lots.map((item) => (
                <LotCard key={item.id} item={item} closed={data.closed[item.id]} />
              ))}
            </ul>
          )}
        </section>
      </main>

      <footer className="tb-foot">
        <p>Licitatii.live, licitatii online din toata tara.</p>
        <nav aria-label="Informatii">
          <Link to="/despre">Despre</Link>
          <Link to="/ajutor">Ajutor</Link>
          <Link to="/termeni">Termeni</Link>
          <Link to="/confidentialitate">Confidentialitate</Link>
        </nav>
      </footer>
    </div>
  )
}
