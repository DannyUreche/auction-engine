import { memo, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useNow } from '../../components/Countdown.jsx'
import { Left, Photo } from './parts.jsx'
import { ago, amount, msLeft, paddleOf } from './format.js'

// Variant 3, "Strigarea": a yellow poster where the type is the picture. The lot closest to its end is on stage and
// the auctioneer's call under its price follows the real time left: "Cine da mai mult?" while there is time,
// "O data!" in the last five minutes, "De doua ori!" in the last minute, "Si a treia oara!" while the server closes
// it, then "Adjudecat!" when it is sold or "Nevandut." when nobody bid. The call grows wider and heavier as it gets
// urgent (one variable font, its width and weight axes); a bid on the lot answers with "Am 1.260!". Photos are
// printed in the poster's two inks.

const BID_CALL_MS = 3500

function callFor(lot, now, closed, bid) {
  if (closed) return closed.winner ? { key: 'sold', text: 'Adjudecat!' } : { key: 'unsold', text: 'Nevandut.' }
  if (bid && now - bid.at < BID_CALL_MS) return { key: 'bid', text: `Am ${amount(bid.amount)}!` }
  const ms = msLeft(lot, now)
  if (ms <= 0) return { key: 'three', text: 'Si a treia oara!' }
  if (ms < 60_000) return { key: 'twice', text: 'De doua ori!' }
  if (ms < 300_000) return { key: 'once', text: 'O data!' }
  return { key: 'idle', text: 'Cine da mai mult?' }
}

function Duo({ item, size, className = '' }) {
  return (
    <span className={`dd-duo ${className}`}>
      <Photo item={item} size={size} />
    </span>
  )
}

function Stage({ lot, closed, bid }) {
  const now = useNow()
  const call = callFor(lot, now, closed, bid)
  const price = Number(closed?.amount ?? lot.currentPrice)
  // the black bar is the last hour: full until then, empty at the close
  const fill = closed ? 0 : Math.min(1, Math.max(0, msLeft(lot, now) / 3_600_000))
  return (
    <section className={`st-stage${closed?.winner ? ' is-sold' : ''}`} aria-labelledby="st-lot">
      <div className="st-stage-text">
        <p className="st-price">
          <span key={price} className="st-price-num">
            {amount(price)}
          </span>{' '}
          lei
        </p>
        <h1 id="st-lot" className="st-lot">
          <Link to={`/items/${lot.id}`}>{lot.name}</Link>
        </h1>
        <p className="st-call" data-call={call.key} aria-live="polite">
          {call.text}
        </p>
        <div className="st-time" aria-hidden="true">
          <span className="st-bar" style={{ transform: `scaleX(${fill})` }} />
        </div>
        <p className="st-time-text">
          {!closed ? (
            <Left item={lot} />
          ) : (
            <span>{closed.winner ? `Vandut cu ${amount(price)} lei` : 'Nimeni nu a licitat, licitatia s-a incheiat'}</span>
          )}
          {!closed && <span>Oferta minima {amount(lot.minimumBid)} lei</span>}
        </p>
        {!closed && (
          <Link to={`/items/${lot.id}`} className="st-bid">
            Liciteaza {amount(lot.minimumBid)} lei
          </Link>
        )}
      </div>
      <Duo item={lot} size="medium" className="st-photo" />
    </section>
  )
}

const NextRow = memo(function NextRow({ item, closed }) {
  return (
    <li className="st-row">
      <Link to={`/items/${item.id}`}>
        {closed ? (
          <span className="st-row-time">{closed.winner ? 'Vandut' : 'Nevandut'}</span>
        ) : (
          <Left item={item} bare className="st-row-time" />
        )}
        <Duo item={item} className="st-row-photo" />
        <span className="st-row-name">{item.name}</span>
        <span className="st-row-price">{amount(closed?.amount ?? item.currentPrice)} lei</span>
      </Link>
    </li>
  )
})

function Hall({ calls }) {
  const now = useNow()
  if (calls.length === 0) return <p className="st-quiet">Nimeni n-a licitat inca. Prima oferta apare aici.</p>
  return (
    <ol className="st-hall">
      {calls.slice(0, 6).map((call) => (
        <li key={call.id}>
          <span className="st-hall-amount">{amount(call.amount)} lei</span>
          <span className="st-hall-who">
            paleta {call.paddle ?? paddleOf(call.bidder?.username)}
            {call.simulated ? ' (simulare)' : ''}, pe <Link to={`/items/${call.item?.id}`}>{call.item?.name}</Link>
          </span>
          <span className="st-hall-when">{ago(call.createdAt, now)}</span>
        </li>
      ))}
    </ol>
  )
}

export default function Strigarea({ data, stage }) {
  const [lotId, setLotId] = useState(null)
  const [bid, setBid] = useState(null)
  const lot = (lotId != null && data.findItem(lotId)) || data.ending?.[0] || null
  const closed = lot ? data.closed[lot.id] : null
  const lotRef = useRef(lot)
  lotRef.current = lot

  // A bid on the lot on stage gets its own call
  useEffect(() => {
    const event = data.last
    if (event?.type === 'bid' && event.itemId === lotRef.current?.id) {
      setLotId(event.itemId)
      setBid({ itemId: event.itemId, amount: event.amount, at: Date.now() })
    }
  }, [data.last])

  // After the closing call the next lot comes on stage
  useEffect(() => {
    if (!closed) return undefined
    const timer = setTimeout(() => setLotId(null), 8000)
    return () => clearTimeout(timer)
  }, [closed])

  useEffect(() => {
    stage.current = () => lot
  })

  const next = (data.ending ?? []).filter((item) => item.id !== lot?.id).slice(0, 8)

  return (
    <div className="st">
      <header className="st-head">
        <Link to="/" className="st-logo" aria-label="Licitatii.live, pagina principala">
          licitatii.live
        </Link>
        <nav className="st-nav" aria-label="Principal">
          <Link to="/cauta">Cauta</Link>
          <Link to="/sell">Vinde</Link>
          <Link to="/live">Live</Link>
          <Link to="/clasament">Clasament</Link>
          <Link to="/login">Intra in cont</Link>
        </nav>
      </header>

      <main id="continut" className="st-main">
        {data.ending === null ? (
          <p className="st-quiet">Licitatorul isi pregateste lista...</p>
        ) : !lot ? (
          <p className="st-quiet">Nicio licitatie nu se inchide acum. Pune tu un obiect la licitatie din Vinde.</p>
        ) : (
          <Stage key={lot.id} lot={lot} closed={closed} bid={bid?.itemId === lot.id ? bid : null} />
        )}

        {next.length > 0 && (
          <section className="st-section" aria-labelledby="st-next-title">
            <h2 id="st-next-title">Urmeaza la strigare</h2>
            <ol className="st-rows">
              {next.map((item) => (
                <NextRow key={item.id} item={item} closed={data.closed[item.id]} />
              ))}
            </ol>
          </section>
        )}

        <section className="st-section" aria-labelledby="st-hall-title">
          <h2 id="st-hall-title">Din sala</h2>
          <Hall calls={data.calls} />
        </section>
      </main>

      <footer className="st-foot">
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
