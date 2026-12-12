import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { useT } from '../i18n.jsx'
import { useDismiss } from './CategoryMenu.jsx'
import CurrencyConverter from './CurrencyConverter.jsx'
import { Icon } from './icons.jsx'

// Pages that show listings (prices in RON): the home page, search, an item, profiles, campaigns, collections, the
// personal feed, compare and the market statistics
// not on an item page: its price has its own RON/EUR switch and the button would cover the bottom bar
const LISTING_PAGES = [/^\/$/, /^\/cauta/, /^\/users\//, /^\/campanii/, /^\/colectii\//, /^\/pentru-tine/, /^\/compara/, /^\/piata/]

// "Curs valutar": a floating button in the bottom-right corner (like Feedback on the left) on every page with
// listings. A tap slides a small box out to its left with the converter (owner's request, 2026-12-04: no big
// dialog); a tap outside, Escape or the x closes it. Below 1500 px the LIVE dock sits in that corner, so the
// button goes above it.
export default function CurrencyButton() {
  const t = useT()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const holder = useRef(null)
  useDismiss(open, setOpen, holder)
  useEffect(() => setOpen(false), [pathname])
  if (!LISTING_PAGES.some((page) => page.test(pathname))) return null

  return (
    <div ref={holder} className="fixed right-4 bottom-[4.5rem] max-sm:bottom-20 z-30 flex items-end gap-2 min-[1500px]:bottom-4">
      {open && (
        <div
          role="dialog"
          aria-labelledby="currency-title"
          className="stay-dark animate-slide-in w-[19rem] max-w-[calc(100vw-5.5rem)] origin-bottom-right rounded-2xl bg-slate-900 p-3 text-slate-100 shadow-2xl ring-1 ring-white/10 sm:max-w-[calc(100vw-12rem)]"
        >
          <div className="mb-2.5 flex items-center gap-2">
            <Icon name="coins" size={18} />
            <h2 id="currency-title" className="flex-1 text-sm font-bold text-white">
              {t('Curs valutar')}
            </h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t('Inchide')}
              className="grid h-7 w-7 place-items-center rounded-full text-base text-slate-300 hover:bg-white/10 hover:text-white"
            >
              ×
            </button>
          </div>
          <CurrencyConverter />
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={t('Curs valutar')}
        aria-expanded={open}
        className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-lg ring-1 ring-slate-300 transition hover:-translate-y-0.5 hover:ring-indigo-400"
      >
        <Icon name="coins" size={18} mono />
        <span className="hidden sm:inline">{t('Curs valutar')}</span>
      </button>
    </div>
  )
}
