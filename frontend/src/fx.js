import { useEffect, useState } from 'react'
import { api } from './api.js'

// Exchange rates from GET /api/fx (the server refreshes them a few times a day): one request per tab, shared by
// every component, reloaded after 30 minutes. A source holds "units of its base currency for 1 unit" of each currency.
let cache = null
let loadedAt = 0
let pending = null

function load() {
  if (cache && Date.now() - loadedAt < 30 * 60_000) return Promise.resolve(cache)
  pending ??= api('/fx', { auth: false })
    .then((data) => {
      cache = data
      loadedAt = Date.now()
      return data
    })
    .finally(() => {
      pending = null
    })
  return pending
}

export function useFx() {
  const [data, setData] = useState(cache)
  useEffect(() => {
    let alive = true
    load()
      .then((fresh) => alive && setData(fresh))
      .catch(() => alive && setData((current) => current ?? { sources: [], countries: [] }))
    return () => {
      alive = false
    }
  }, [])
  return data
}

// amount of `from` in `to`, through the source's base currency; null when the source lacks one of them
export function convert(source, amount, from, to) {
  const a = source?.rates?.[from]
  const b = source?.rates?.[to]
  if (a == null || b == null || !Number.isFinite(amount)) return null
  return (amount * a) / b
}

const DIGITS = { HUF: 0, JPY: 0, KRW: 0, ISK: 0, IDR: 0, UAH: 2 }
export function formatAmount(value, currency) {
  if (value == null) return ''
  const digits = DIGITS[currency] ?? (Math.abs(value) < 1 ? 4 : 2)
  return value.toLocaleString('ro-RO', { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits })
}

// Typed text -> number ("1 234,5" and "1234.5" both work)
export function parseAmount(text) {
  const clean = String(text).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')
  const value = Number.parseFloat(clean)
  return Number.isFinite(value) ? value : null
}
