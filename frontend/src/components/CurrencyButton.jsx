import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router'
import { useT } from '../i18n.jsx'
import CurrencyConverter from './CurrencyConverter.jsx'
import { Icon } from './icons.jsx'

// Pages that show listings (prices in RON): the home page, search, an item, profiles, campaigns, collections, the
// personal feed, compare and the market statistics
const LISTING_PAGES = [/^\/$/, /^\/cauta/, /^\/items\//, /^\/users\//, /^\/campanii/, /^\/colectii\//, /^\/pentru-tine/, /^\/compara/, /^\/piata/]

// "Curs valutar": a floating button in the bottom-right corner (like Feedback on the left) on every page with
// listings. It opens the currency converter in a large dialog. Below 1500 px the LIVE dock sits in that corner,
// so the button goes above it.
export default function CurrencyButton() {
  const t = useT()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (event) => event.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!LISTING_PAGES.some((page) => page.test(pathname))) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('Curs valutar')}
        className="fixed right-4 bottom-[4.5rem] z-30 inline-flex items-center gap-2 rounded-full bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-lg ring-1 ring-slate-300 transition hover:-translate-y-0.5 hover:ring-indigo-400 min-[1500px]:bottom-4"
      >
        <Icon name="coins" size={18} mono />
        <span className="hidden sm:inline">{t('Curs valutar')}</span>
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="currency-title"
              onClick={(event) => event.stopPropagation()}
              className="animate-fade-up stay-dark menu-scroll max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-slate-900 p-5 text-slate-100 shadow-2xl ring-1 ring-white/10 sm:p-7"
            >
              <div className="mb-5 flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15">
                  <Icon name="coins" size={24} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 id="currency-title" className="text-xl font-bold text-white">
                    {t('Curs valutar')}
                  </h2>
                  <p className="text-sm text-slate-300">{t('Cursul zilei si un convertor intre oricare doua monede')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={t('Inchide')}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-lg text-white ring-1 ring-white/20 hover:bg-white/20"
                >
                  ×
                </button>
              </div>
              <CurrencyConverter large />
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
