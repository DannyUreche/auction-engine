import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useT } from '../i18n.jsx'

// Back / forward like the browser's arrows, inside the header (handy in the installed app, which has no browser bar).
// Chrome and Edge tell whether there is somewhere to go (Navigation API); other browsers keep both buttons enabled.
export default function HistoryButtons({ className = '' }) {
  const t = useT()
  const navigate = useNavigate()
  const location = useLocation()
  const [can, setCan] = useState({ back: true, forward: true })

  useEffect(() => {
    const nav = window.navigation
    if (nav && 'canGoBack' in nav) setCan({ back: nav.canGoBack, forward: nav.canGoForward })
  }, [location])

  const button =
    'grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/80 text-slate-600 ring-1 ring-slate-200 transition hover:bg-white hover:text-indigo-600 disabled:opacity-40 disabled:hover:bg-white/80 disabled:hover:text-slate-600'
  // the Layout places them: next to the logo from sm up, at the start of the nav row on phones
  return (
    <div className={`items-center gap-1 ${className}`}>
      <button type="button" onClick={() => navigate(-1)} disabled={!can.back} aria-label={t('Inapoi')} title={t('Inapoi')} className={button}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>
      <button type="button" onClick={() => navigate(1)} disabled={!can.forward} aria-label={t('Inainte')} title={t('Inainte')} className={button}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>
    </div>
  )
}
