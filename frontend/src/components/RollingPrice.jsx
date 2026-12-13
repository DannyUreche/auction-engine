import { useEffect, useRef, useState } from 'react'
import { formatPrice } from '../api.js'

// A price whose digits roll like an odometer when it changes (each digit is a 0-9 strip moved with a transform) and
// flash green when it goes up. Digits are keyed from the right, so 990 -> 1.000 rolls the right columns. Screen
// readers get the plain text. Used on the item page and on the item cards.
export default function RollingPrice({ value, className = '' }) {
  const text = formatPrice(value)
  const previous = useRef(Number(value))
  const [rises, setRises] = useState(0)

  useEffect(() => {
    if (Number(value) > previous.current) setRises((n) => n + 1)
    previous.current = Number(value)
  }, [value])

  // Two classes with the same animation: switching between them restarts it without re-creating the digits
  const flash = rises === 0 ? '' : rises % 2 ? 'animate-price-up' : 'animate-price-up-again'
  return (
    <span className={`relative inline-flex ${className}`}>
      <span className="sr-only">{text}</span>
      {/* leading-none: the separators and "RON" get the same 1em line box as the digit strips, otherwise their
          taller line box pushed the dot, the comma and the currency below the digits */}
      <span aria-hidden="true" className={`inline-flex leading-none ${flash}`}>
        {[...text].map((char, i) =>
          /\d/.test(char) ? (
            <span key={text.length - i} className="rolling-digit">
              <span style={{ transform: `translateY(${-Number(char)}em)` }}>
                {'0123456789'.split('').map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          ) : (
            <span key={`${text.length - i}${char}`} className="whitespace-pre">
              {char}
            </span>
          ),
        )}
      </span>
    </span>
  )
}
