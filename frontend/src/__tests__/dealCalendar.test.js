import { describe, expect, it } from 'vitest'
import { calendarLists, DAY, daysText, progress, startsIn, timeLeft } from '../dealCalendar.js'

describe('daysText', () => {
  it('writes Romanian day counts', () => {
    expect(daysText(1)).toBe('1 zi')
    expect(daysText(4)).toBe('4 zile')
    expect(daysText(19)).toBe('19 zile')
    expect(daysText(20)).toBe('20 de zile')
    expect(daysText(51)).toBe('51 de zile')
    expect(daysText(100)).toBe('100 de zile')
    expect(daysText(112)).toBe('112 zile')
    expect(daysText(122)).toBe('122 de zile')
  })
})

describe('timeLeft and startsIn', () => {
  it('counts days, then turns into a clock under two days', () => {
    expect(timeLeft(4 * DAY + 3600e3)).toBe('mai sunt 4 zile')
    expect(timeLeft(2 * DAY)).toBe('mai sunt 2 zile')
    expect(timeLeft(DAY + 4 * 3600e3 + 150e3)).toBe('mai sunt 28:02:30')
    expect(timeLeft(-5000)).toBe('mai sunt 00:00:00')
  })

  it('says when a campaign starts', () => {
    expect(startsIn(5 * 3600e3)).toBe('incepe maine')
    expect(startsIn(50.2 * DAY)).toBe('peste 51 de zile')
    expect(startsIn(2.5 * DAY)).toBe('peste 3 zile')
  })
})

describe('progress', () => {
  it('is the share of the campaign that has passed', () => {
    expect(progress(0, 100, 25)).toBe(0.25)
    expect(progress(0, 100, -5)).toBe(0)
    expect(progress(0, 100, 150)).toBe(1)
  })
})

describe('calendarLists', () => {
  const at = (days) => new Date(Date.UTC(2026, 11, 20) + days * DAY).toISOString().slice(0, 19)
  const now = Date.UTC(2026, 11, 20)
  const campaigns = [
    { slug: 'craciun-2026', name: 'Cadouri de Craciun', state: 'RUNNING', startsAt: at(-19), endsAt: at(4) },
    { slug: 'valentine-2027', name: "Valentine's si Dragobete", state: 'UPCOMING', startsAt: at(52), endsAt: at(66) },
    { slug: 'craciun-2027', name: 'Cadouri de Craciun', state: 'UPCOMING', startsAt: at(346), endsAt: at(369) },
    { slug: 'black-friday-2026', name: 'Black Friday', state: 'ENDED', startsAt: at(-24), endsAt: at(-21) },
  ]

  it('splits running and next, without next year\'s edition of a running one or ended ones', () => {
    const { running, next } = calendarLists(campaigns, now)
    expect(running.map((c) => c.slug)).toEqual(['craciun-2026'])
    expect(next.map((c) => c.slug)).toEqual(['valentine-2027'])
  })

  it('keeps next year\'s edition once this one is over', () => {
    const { running, next } = calendarLists(campaigns, now + 5 * DAY)
    expect(running).toEqual([])
    expect(next.map((c) => c.slug)).toEqual(['valentine-2027', 'craciun-2027'])
  })

  it('waits for the list', () => {
    expect(calendarLists(null, now)).toEqual({ running: [], next: [] })
  })
})
