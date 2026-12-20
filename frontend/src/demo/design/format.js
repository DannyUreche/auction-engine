import { parseDate } from '../../api.js'

// Shared formatting for the three yellow-and-black design demos (/demo/design)

const wholeFormat = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 0 })
// "1.250": whole lei with the Romanian thousands dot
export const amount = (value) => wholeFormat.format(Math.round(Number(value) || 0))

// "1 lot", "5 loturi", "1.799 de loturi" (Romanian puts "de" after 20 and up, except 101-119 and the like)
export function countOf(value, one, many) {
  const count = Number(value) || 0
  if (count === 1) return `1 ${one}`
  const rest = count % 100
  return `${amount(count)} ${count >= 20 && (rest === 0 || rest >= 20) ? 'de ' : ''}${many}`
}

// How long ago, the way people say it: "chiar acum", "acum 4 min", "acum o ora", "acum 3 ore", "acum 2 zile"
export function ago(value, now) {
  const seconds = Math.max(0, Math.round((now - parseDate(value).getTime()) / 1000))
  if (seconds < 45) return 'chiar acum'
  if (seconds < 3600) return `acum ${Math.max(1, Math.round(seconds / 60))} min`
  const hours = Math.floor(seconds / 3600)
  if (hours < 24) return hours === 1 ? 'acum o ora' : `acum ${countOf(hours, 'ora', 'ore')}`
  const days = Math.floor(hours / 24)
  return days === 1 ? 'acum o zi' : `acum ${countOf(days, 'zi', 'zile')}`
}

// A lot number as a sale-room board writes it: 214 -> "0214"
export const lotNumber = (id) => String(id).padStart(4, '0')

// Minimum next bid for a price (the same tiers as BidRules on the server)
export function nextBid(price) {
  const value = Number(price) || 0
  return value + (value < 100 ? 1 : value < 1000 ? 5 : value < 10000 ? 10 : 50)
}

// A stable three-digit paddle number for a bidder: the sale room calls numbers, not names
export function paddleOf(username) {
  let hash = 7
  for (const char of username ?? '') hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return 100 + (hash % 900)
}

export const msLeft = (item, now) => parseDate(item.endTime).getTime() - now

// "3h 12m", "14m 05s", "45s", "1 zi 4h", "3 zile"
export function leftText(ms) {
  if (ms <= 0) return 'se inchide acum'
  const total = Math.floor(ms / 1000)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, '0')
  if (days >= 2) return `${days} zile`
  if (days === 1) return `1 zi ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${total % 60}s`
}

const timeFormat = new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' })
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' })
const weekdayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Bucharest', weekday: 'short' })
const shortDate = new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', day: 'numeric', month: 'numeric' })
const WEEKDAYS = { Sun: 'duminica', Mon: 'luni', Tue: 'marti', Wed: 'miercuri', Thu: 'joi', Fri: 'vineri', Sat: 'sambata' }

// Bucharest wall-clock time of a server date: "08:04"
export const clockOf = (value) => timeFormat.format(parseDate(value))

// When a listing closes, in words: "azi la 21:30", "maine la 20:15", "marti la 20:30", "pe 3.1 la 20:00"
export function closesAt(endTime, now) {
  const end = parseDate(endTime)
  const at = timeFormat.format(end)
  const day = dayFormat.format(end)
  if (day === dayFormat.format(now)) return `azi la ${at}`
  if (day === dayFormat.format(now + 86_400_000)) return `maine la ${at}`
  if (end.getTime() - now < 6 * 86_400_000) return `${WEEKDAYS[weekdayFormat.format(end)]} la ${at}`
  return `pe ${shortDate.format(end)} la ${at}`
}

// Text a split-flap board can show: capitals without diacritics, only the characters on its flaps
export function flapText(text) {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 .:-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
