import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import './design.css'
import { useDesignData } from './useDesignData.js'
import Tabela from './Tabela.jsx'
import Eticheta from './Eticheta.jsx'
import Strigarea from './Strigarea.jsx'

// Design demos (/demo/design?v=1..3&mod=zi|noapte), asked for by the owner on 2026-12-20: the current look reads as
// made by AI (aurora, neon, glass, gradient text, indigo), the new one must be yellow and black, interesting and
// moving, and look made by people. Three directions on the same real data, outside the site's Layout; each has a
// day and a night version (yellow and black swap places). The bar at the bottom switches them and can simulate a
// bid or a sale on this page only: nothing is sent to the server.

const VARIANTS = [
  {
    id: '1',
    slug: 'tabela',
    name: 'Tabela',
    mode: 'noapte',
    page: { zi: '#FFB81C', noapte: '#000000' },
    Component: Tabela,
    about: 'Tabela din sala: arata lotul licitat ultimul, pe palete care se intorc.',
  },
  {
    id: '2',
    slug: 'eticheta',
    name: 'Eticheta',
    mode: 'zi',
    page: { zi: '#FFD100', noapte: '#000000' },
    Component: Eticheta,
    about: 'Rafturi cu etichete electronice de pret: fiecare oferta reimprospateaza eticheta.',
  },
  {
    id: '3',
    slug: 'strigarea',
    name: 'Strigarea',
    mode: 'zi',
    page: { zi: '#FFE600', noapte: '#000000' },
    Component: Strigarea,
    about: 'Strigarea licitatorului: textul se lateste si se ingroasa pe masura ce se apropie finalul.',
  },
]

function DemoBar({ variant, mode, choose, onBid, onSold }) {
  const [open, setOpen] = useState(true)
  if (!open) {
    return (
      <button type="button" className="dd-bar-pill" onClick={() => setOpen(true)}>
        Demo design
      </button>
    )
  }
  return (
    <aside className="dd-bar" aria-label="Comenzi pentru demo">
      <div className="dd-bar-top">
        <strong>Demo design</strong>
        <span className="dd-bar-about">{variant.about}</span>
        <button type="button" className="dd-bar-hide" onClick={() => setOpen(false)}>
          Ascunde
        </button>
      </div>
      <div className="dd-bar-controls">
        <div role="group" aria-label="Varianta">
          {VARIANTS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={option.id === variant.id}
              onClick={() => choose({ v: option.id, mod: null })}
            >
              <span className="dd-bar-num">{option.id}. </span>
              {option.name}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Lumina">
          <button type="button" aria-pressed={mode === 'zi'} onClick={() => choose({ mod: 'zi' })}>
            Zi
          </button>
          <button type="button" aria-pressed={mode === 'noapte'} onClick={() => choose({ mod: 'noapte' })}>
            Noapte
          </button>
        </div>
        <div role="group" aria-label="Simulari, doar in pagina asta">
          <button type="button" onClick={onBid} title="Doar in pagina asta, nu se trimite nimic">
            Simuleaza o oferta
          </button>
          <button type="button" onClick={onSold} title="Doar in pagina asta, nu se trimite nimic">
            Simuleaza adjudecarea
          </button>
        </div>
        <Link to="/">Site-ul actual</Link>
      </div>
    </aside>
  )
}

export default function DesignDemo() {
  const [params, setParams] = useSearchParams()
  const variant = VARIANTS.find((option) => option.id === params.get('v')) ?? VARIANTS[0]
  const asked = params.get('mod')
  const mode = asked === 'zi' || asked === 'noapte' ? asked : variant.mode
  const data = useDesignData()
  const stage = useRef(null)

  useEffect(() => {
    document.title = `Demo design ${variant.id}: ${variant.name} - Licitatii.live`
  }, [variant])

  // Scrolling past the top or bottom shows the page behind: the design's color, not the site's
  useEffect(() => {
    const root = document.documentElement
    const before = root.style.backgroundColor
    root.style.backgroundColor = variant.page[mode]
    return () => {
      root.style.backgroundColor = before
    }
  }, [variant, mode])

  const choose = (change) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        Object.entries(change).forEach(([key, value]) => (value == null ? next.delete(key) : next.set(key, value)))
        return next
      },
      { replace: true },
    )

  const { Component } = variant
  return (
    <div className={`dd dd-${variant.slug}`} data-mode={mode}>
      <Component key={variant.id} data={data} stage={stage} />
      <DemoBar
        variant={variant}
        mode={mode}
        choose={choose}
        onBid={() => data.simulateBid(stage.current?.())}
        onSold={() => data.simulateClose(stage.current?.())}
      />
    </div>
  )
}
