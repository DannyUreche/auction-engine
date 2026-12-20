import { useEffect, useRef, useState } from 'react'
import { useNow } from '../../components/Countdown.jsx'
import { closesAt, leftText, msLeft } from './format.js'

// Small pieces shared by the design demos

// Time left of a listing on the page's shared one-second clock; data-soon marks the last hour. bare = only the time
// ("14m 05s", "marti la 20:30"), for places where the column says what it is.
export function Left({ item, className = '', bare = false }) {
  const now = useNow()
  const ms = msLeft(item, now)
  const far = ms > 86_400_000
  const text = far ? closesAt(item.endTime, now) : leftText(ms)
  return (
    <span className={className} data-soon={ms < 3_600_000 || undefined}>
      {bare ? text : far ? `inchide ${text}` : `inchide in ${text}`}
    </span>
  )
}

// A listing's main photo: the server's 480 px copy for lists, the 1280 px one for big pictures
export function Photo({ item, className = '', size = 'thumb' }) {
  if (!item?.imageUrl) {
    return (
      <span className={`dd-nophoto ${className}`} aria-hidden="true">
        {item?.name?.[0]?.toUpperCase()}
      </span>
    )
  }
  return <img className={className} src={`${item.imageUrl}?size=${size}`} alt={item.name} loading="lazy" decoding="async" />
}

// The id that just arrived at the top of a list (for 1.6 s), never the first one the page loaded with
export function useFresh(id) {
  const seen = useRef(undefined)
  const [fresh, setFresh] = useState(null)
  useEffect(() => {
    if (id == null) return undefined
    if (seen.current === undefined) {
      seen.current = id
      return undefined
    }
    if (id === seen.current) return undefined
    seen.current = id
    setFresh(id)
    const timer = setTimeout(() => setFresh(null), 1600)
    return () => clearTimeout(timer)
  }, [id])
  return fresh
}
