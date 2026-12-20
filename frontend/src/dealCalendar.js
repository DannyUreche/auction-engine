import { parseDate } from './api.js'

// The plain logic of the discount calendar (components/DealCalendar.jsx and /campanii), unit-tested

const pad = (n) => String(n).padStart(2, '0')
export const DAY = 86_400_000

// "4 zile", "20 de zile": Romanian puts "de" before numbers whose last two digits are 00 or 20-99
export function daysText(n) {
  const rest = n % 100
  return n === 1 ? '1 zi' : rest === 0 || rest >= 20 ? `${n} de zile` : `${n} zile`
}

// "mai sunt 4 zile" while two days or more are left, then a clock: "mai sunt 31:04:09"
export function timeLeft(ms) {
  const days = Math.floor(ms / DAY)
  if (days >= 2) return `mai sunt ${daysText(days)}`
  const s = Math.max(0, Math.floor(ms / 1000))
  return `mai sunt ${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
}

// "incepe maine" / "peste 51 de zile" for a campaign that has not started
export function startsIn(ms) {
  const days = Math.ceil(ms / DAY)
  return days <= 1 ? 'incepe maine' : `peste ${daysText(days)}`
}

// How much of a campaign has passed, 0..1
export function progress(start, end, now) {
  return end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : 1
}

// The running campaigns, then the next ones without the next edition of a running one (this year's Christmas and
// next year's read like the same campaign twice)
export function calendarLists(campaigns, now) {
  const live = (campaigns ?? []).filter((c) => c.state !== 'ENDED' && parseDate(c.endsAt).getTime() > now)
  const running = live.filter((c) => parseDate(c.startsAt).getTime() <= now)
  const next = live.filter((c) => parseDate(c.startsAt).getTime() > now && !running.some((r) => r.name === c.name))
  return { running, next }
}
