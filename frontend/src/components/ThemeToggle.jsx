import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './icons.jsx'
import { useT } from '../i18n.jsx'
import { THEMES, applyTheme, useTheme } from '../theme.js'

// Each option shows its own look in fixed colours (page, an item card, a button), whatever the current one is
const PREVIEWS = {
  'mov-zi': { page: '#eef2ff', card: '#ffffff', edge: '#e2e8f0', label: '#ffffff', ink: '#334155', button: 'linear-gradient(90deg, #6366f1, #d946ef)' },
  'mov-noapte': { page: '#020617', card: '#0f172a', edge: '#334155', label: '#0f172a', ink: '#cbd5e1', button: 'linear-gradient(90deg, #6366f1, #d946ef)' },
  'galben-zi': { page: '#ffd100', card: '#000000', edge: '#ffffff', label: '#000000', ink: '#ffffff', button: '#000000' },
  'galben-noapte': { page: '#000000', card: '#000000', edge: 'rgb(255 209 0 / 0.6)', label: '#000000', ink: '#e5e5e5', button: '#ffd100' },
}

function Preview({ id }) {
  const p = PREVIEWS[id]
  return (
    <span aria-hidden="true" className="relative block h-14 overflow-hidden rounded-md" style={{ background: p.page, boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.12)' }}>
      <span className="absolute top-2 bottom-[-4px] left-2.5 w-11 overflow-hidden rounded" style={{ background: p.card, boxShadow: `0 0 0 1.5px ${p.edge}` }}>
        <span className="block h-4" style={{ background: '#94a3b8' }} />
        <span className="m-[3px] block rounded-[3px] px-1 pt-1 pb-3" style={{ background: p.label }}>
          <span className="block h-[3px] w-6 rounded-full" style={{ background: p.ink }} />
          <span className="mt-1 block h-[3px] w-4 rounded-full" style={{ background: p.ink, opacity: 0.55 }} />
        </span>
      </span>
      <span className="absolute right-2.5 bottom-2.5 h-3 w-9 rounded-full" style={{ background: p.button }} />
    </span>
  )
}

// The theme button (sun by day, moon at night; the dot shows the palette): opens a small panel with the four looks -
// the neon purple one and the yellow-and-black one, each by day and by night. The panel is rendered on <body>
// because the button often sits in boxes that clip (the phone shortcut row) or move (the Profil menu).
export default function ThemeToggle() {
  const t = useT()
  const current = useTheme()
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState(null)
  const button = useRef(null)
  const panel = useRef(null)
  const theme = THEMES.find((x) => x.id === current) ?? THEMES[0]

  // Under the button (above it when there is no room below), kept inside the screen
  useLayoutEffect(() => {
    if (!open) return setPlace(null)
    const box = button.current.getBoundingClientRect()
    const width = panel.current.offsetWidth
    const height = panel.current.offsetHeight
    const left = Math.max(8, Math.min(box.right - width, window.innerWidth - width - 8))
    const below = box.bottom + 8
    const top = below + height > window.innerHeight - 8 ? Math.max(8, box.top - height - 8) : below
    setPlace({ left, top })
  }, [open])

  // once placed (a hidden panel can't take the focus): the chosen look, so the keyboard starts there
  useEffect(() => {
    if (place) panel.current?.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true })
  }, [place])

  useEffect(() => {
    if (!open) return
    const outside = (event) => !panel.current?.contains(event.target) && !button.current?.contains(event.target) && setOpen(false)
    const keys = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    const close = () => setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keys)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', keys)
      window.removeEventListener('resize', close)
    }
  }, [open])

  // Tab past the last option (or Shift+Tab before the first) goes back to the button instead of the end of the page
  const onPanelKey = (event) => {
    if (event.key !== 'Tab') return
    const options = [...panel.current.querySelectorAll('button')]
    const leaving = event.shiftKey ? document.activeElement === options[0] : document.activeElement === options.at(-1)
    if (leaving) {
      event.preventDefault()
      setOpen(false)
      button.current?.focus()
    }
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('Tema: {name}', { name: t(theme.label) })}
        title={t('Tema')}
        className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/80 text-slate-600 ring-1 ring-slate-200 transition hover:text-indigo-600 hover:ring-indigo-300"
      >
        <span key={current} className="grid animate-fade-in place-items-center">
          <Icon name={theme.dark ? 'moon' : 'sun'} size={19} />
        </span>
        <span
          aria-hidden="true"
          className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-white"
          style={{ background: theme.palette === 'galben' ? '#ffd100' : 'linear-gradient(135deg, #6366f1, #d946ef)', boxShadow: theme.palette === 'galben' ? 'inset 0 0 0 1px #000' : undefined }}
        />
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            role="dialog"
            aria-label={t('Tema')}
            onKeyDown={onPanelKey}
            style={place ?? { visibility: 'hidden', left: 0, top: 0 }}
            className="fixed z-[70] w-64 animate-fade-in rounded-2xl bg-white p-3 shadow-2xl ring-1 ring-slate-200"
          >
            <p className="px-1 pb-2 text-sm font-semibold text-slate-900">{t('Tema')}</p>
            <div className="grid grid-cols-2 gap-2">
              {THEMES.map((option) => {
                const chosen = option.id === current
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => applyTheme(option.id)}
                    className={`rounded-xl p-1.5 text-left ring-1 transition ${chosen ? 'bg-indigo-50 ring-2 ring-indigo-600' : 'ring-slate-200 hover:ring-slate-400'}`}
                  >
                    <Preview id={option.id} />
                    <span className="mt-1.5 flex items-center justify-between gap-1 px-0.5 text-[13px] font-medium text-slate-800">
                      {t(option.label)}
                      {chosen && (
                        <svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15" className="shrink-0">
                          <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
