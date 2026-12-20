import { useAuth } from '../auth.jsx'
import { listingActions } from '../listingActions.js'

const DOTS = [
  ['offer', 'act-dot-offer', 'Poti face o oferta'],
  ['bid', 'act-dot-bid', 'Poti licita'],
  ['buy', 'act-dot-buy', 'Poti cumpara acum'],
]

// Small dots in a corner of a listing's photo (ItemCard, the search list, the related listings; owner 2026-12-20):
// one per thing you can do there now, in the colour of its button at the bottom of the listing page - offer white,
// bid amber, buy indigo; green and yellow in the yellow look (index.css and galben.css .act-dot-*)
export default function ActionDots({ item, className = '' }) {
  const user = useAuth()?.user
  const actions = listingActions(item, user?.id)
  const shown = actions ? DOTS.filter(([key]) => actions[key]) : []
  if (!shown.length) return null
  return (
    <span className={`flex items-center gap-[3px] rounded-full bg-black/55 px-[5px] py-1 ring-1 ring-white/25 ${className}`}>
      {shown.map(([key, color, label]) => (
        <span key={key} role="img" aria-label={label} title={label} className={`act-dot ${color}`} />
      ))}
    </span>
  )
}
