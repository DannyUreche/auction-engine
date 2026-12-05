import { useState } from 'react'
// Imaginea unui obiect sau, daca nu are, un fundal colorat cu initiala numelui
const PLACEHOLDER_COLORS = [
  'from-indigo-100 to-violet-200 text-indigo-500',
  'from-amber-100 to-orange-200 text-amber-600',
  'from-emerald-100 to-teal-200 text-emerald-600',
  'from-sky-100 to-blue-200 text-sky-600',
  'from-rose-100 to-pink-200 text-rose-500',
]

// small: pentru miniaturi (ex: tabelul din pagina de administrare)
// Cards and lists get the server-made thumbnail (?size=thumb, ~30 KB); full = the big photo (item page): the browser
// picks the 1280 px copy (?size=medium) or the original (up to 2048 px) for the screen through srcset/sizes.
// The photo fades in from a blur when it has loaded.
export const photoSrcSet = (url) => `${url}?size=medium 1280w, ${url} 2048w`

export default function ItemImage({ item, className = '', small = false, full = false, sizes = '100vw' }) {
  const [loaded, setLoaded] = useState(false)
  if (item.imageUrl) {
    return (
      <img
        src={full ? item.imageUrl : `${item.imageUrl}?size=thumb`}
        srcSet={full ? photoSrcSet(item.imageUrl) : undefined}
        sizes={full ? sizes : undefined}
        alt={item.name}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        className={`object-cover transition-[filter,opacity] duration-500 ${loaded ? 'opacity-100 blur-0' : 'bg-slate-200 opacity-60 blur-md'} ${className}`}
      />
    )
  }
  const color = PLACEHOLDER_COLORS[item.id % PLACEHOLDER_COLORS.length]
  return (
    <div className={`grid place-items-center bg-gradient-to-br ${color} ${className}`}>
      <span aria-hidden="true" className={`font-bold opacity-60 ${small ? 'text-base' : 'text-5xl'}`}>{item.name?.[0]?.toUpperCase()}</span>
    </div>
  )
}
