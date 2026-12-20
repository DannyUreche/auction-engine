import { memo, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { reducedMotion } from '../../perf.js'
import { Left, Photo } from './parts.jsx'
import { amount, countOf } from './format.js'

// Variant 2, "Eticheta": a shop with a yellow wall where the listings stand on black shelves and every price sits on
// an electronic shelf label, the e-paper kind that the shop changes from far away. When a bid comes in, the label
// redraws itself the way e-paper does (it flashes black and white, then shows the new price) and keeps a yellow
// "+5 lei acum" line for a while; a sold listing's label turns black, one that ended without a bid says "Nevandut".
// On load every label does one first refresh, shelf after shelf.

// Runs an e-paper refresh on an element: the flashes are CSS (.is-refreshing), the new content comes in halfway
function useRefresh() {
  const timers = useRef([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  return (element, delay, halfway) => {
    if (!element || reducedMotion()) {
      halfway?.()
      return
    }
    timers.current.push(
      setTimeout(() => {
        element.classList.remove('is-refreshing')
        void element.offsetWidth
        element.classList.add('is-refreshing')
        timers.current.push(setTimeout(() => halfway?.(), 330))
        timers.current.push(setTimeout(() => element.classList.remove('is-refreshing'), 720))
      }, delay),
    )
  }
}

function Label({ item, closed, boot, big }) {
  const ref = useRef(null)
  const refresh = useRefresh()
  const price = Number(closed?.amount ?? item.currentPrice)
  // open, sold (somebody won it) or unsold (it ended without a single bid)
  const state = !closed ? 'open' : closed.winner ? 'sold' : 'unsold'
  const [shown, setShown] = useState({ price, state })
  const [news, setNews] = useState(null)

  useEffect(() => {
    refresh(ref.current, boot)
    // once, when the label comes on the shelf
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (shown.price === price && shown.state === state) return
    const raise = price - shown.price
    refresh(ref.current, 0, () => {
      setShown({ price, state })
      setNews(state === 'open' && raise > 0 ? `+${amount(raise)} lei acum` : null)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [price, state])

  // the yellow line goes away after a while, with a small refresh of its own
  useEffect(() => {
    if (!news) return undefined
    const timer = setTimeout(() => refresh(ref.current, 0, () => setNews(null)), 12_000)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [news])

  return (
    <span ref={ref} className={`et-label${shown.state === 'open' ? '' : ` is-${shown.state}`}`}>
      {news && <span className="et-news">{news}</span>}
      <span className="et-name">{item.name}</span>
      {shown.state === 'sold' ? (
        <span className="et-price">
          <span className="et-num">Vandut</span>
          <span className="et-unit">cu {amount(shown.price)} lei</span>
        </span>
      ) : shown.state === 'unsold' ? (
        <span className="et-price">
          <span className="et-num">Nevandut</span>
          <span className="et-unit">fara oferte</span>
        </span>
      ) : (
        <span className="et-price">
          <span className="et-num">{amount(shown.price)}</span>
          <span className="et-unit">lei</span>
        </span>
      )}
      <span className="et-meta">
        {shown.state === 'open' ? <Left item={item} /> : <span>Licitatia s-a incheiat</span>}
        {big && shown.state === 'open' ? (
          <span>Oferta minima {amount(item.minimumBid)} lei</span>
        ) : (
          item.county && <span>jud. {item.county}</span>
        )}
      </span>
    </span>
  )
}

const Product = memo(function Product({ item, closed, boot, big }) {
  return (
    <li className="et-product">
      <Link to={`/items/${item.id}`} className="et-link">
        <span className="et-photo">
          <Photo item={item} />
        </span>
        <span className="et-rail">
          <Label item={item} closed={closed} boot={boot} big={big} />
        </span>
      </Link>
    </li>
  )
})

function Shelf({ id, title, note, items, row, closed, big = false }) {
  if (!items?.length) return null
  return (
    <section className="et-shelf" aria-labelledby={id}>
      <div className="et-wall">
        <h2 id={id}>{title}</h2>
        {note && <p>{note}</p>}
      </div>
      <ul className={`et-row${big ? ' is-big' : ''}`}>
        {items.map((item, i) => (
          <Product key={item.id} item={item} closed={closed[item.id]} boot={row * 260 + i * 70} big={big} />
        ))}
      </ul>
    </section>
  )
}

export default function Eticheta({ data, stage }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const ending = data.ending ?? []
  const first = ending.slice(0, 4)
  const next = ending.slice(4, 14)
  const newest = (data.newest ?? []).filter((item) => !first.concat(next).some((shown) => shown.id === item.id)).slice(0, 10)

  // "Simuleaza" picks a label on the top shelf, the one in view
  useEffect(() => {
    stage.current = () => first[Math.floor(Math.random() * first.length)]
  })

  return (
    <div className="et">
      <header className="et-sign">
        <div className="et-sign-inner">
          <Link to="/" className="et-logo" aria-label="Licitatii.live, pagina principala">
            Licitatii.live
          </Link>
          <span className="et-nonstop">Deschis non-stop</span>
          <form
            className="et-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault()
              navigate(`/cauta?q=${encodeURIComponent(query.trim())}`)
            }}
          >
            <label htmlFor="et-q" className="sr-only">
              Cauta pe rafturi
            </label>
            <input id="et-q" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cauta pe rafturi" />
            <button type="submit">Cauta</button>
          </form>
          <nav className="et-nav" aria-label="Principal">
            <Link to="/sell">Vinde</Link>
            <Link to="/live">Live</Link>
            <Link to="/clasament">Clasament</Link>
            <Link to="/login">Intra in cont</Link>
          </nav>
        </div>
      </header>

      <main id="continut" className="et-store">
        <h1 className="sr-only">Licitatii care se inchid curand</h1>
        {data.ending === null ? (
          <p className="et-quiet">Se pun etichetele...</p>
        ) : ending.length === 0 ? (
          <p className="et-quiet">Rafturile sunt goale acum. Pune tu primul obiect la licitatie din Vinde.</p>
        ) : (
          <>
            <Shelf
              id="et-first"
              title="Se inchid primele"
              note={
                data.stats
                  ? `Din ${countOf(data.stats.activeItems, 'licitatie deschisa', 'licitatii deschise')}, acestea se termina cel mai curand.`
                  : null
              }
              items={first}
              row={0}
              closed={data.closed}
              big
            />
            <Shelf id="et-next" title="Urmeaza la rand" items={next} row={1} closed={data.closed} />
            <Shelf id="et-new" title="Abia puse pe raft" items={newest} row={2} closed={data.closed} />
          </>
        )}
      </main>

      <footer className="et-foot">
        <p>Licitatii.live, licitatii online din toata tara. Preturile de pe etichete se schimba la fiecare oferta.</p>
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
