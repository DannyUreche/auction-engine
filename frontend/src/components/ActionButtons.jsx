import { Link } from 'react-router'

// The buttons at the bottom of a listing and of the chat with its seller (owner, 2026-12-12): Fa o oferta, Liciteaza
// next to Cumpara, and Liciteaza alone when the listing has no buy-now price. `stay-dark` keeps the same strong
// colours in light and dark mode (the dark theme swaps the slate scale, which made the outlined button hard to read).
// The yellow look turns Liciteaza green (galben.css .act-bid, owner 2026-12-20). The dots on the cards (ActionDots)
// wear these colours.
// Each action is { label, to } (a link) or { label, onClick }; a missing one is not shown.
export default function ActionButtons({ offer, bid, buy }) {
  return (
    <div className="stay-dark flex gap-2">
      {offer && <Action {...offer} className="bg-white text-slate-900 ring-2 ring-slate-300 hover:bg-slate-100" />}
      {bid && <Action {...bid} className="act-bid bg-amber-400 text-slate-950 hover:bg-amber-300" />}
      {buy && <Action {...buy} className="bg-indigo-600 text-white hover:bg-indigo-500" />}
    </div>
  )
}

function Action({ label, to, onClick, className }) {
  const style = `flex min-h-10 flex-1 items-center justify-center rounded-full px-2 text-center text-[13px] font-medium whitespace-nowrap shadow-sm ${className}`
  return to ? (
    <Link to={to} className={style}>
      {label}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={style}>
      {label}
    </button>
  )
}
