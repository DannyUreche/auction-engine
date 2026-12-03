import { describe, expect, it } from 'vitest'
import { convert, formatAmount, parseAmount } from '../fx.js'
import { detectCountry, marketOf } from '../markets.js'

// BNR-like source: RON for 1 unit of each currency
const bnr = { base: 'RON', rates: { RON: 1, EUR: 5.3421, USD: 4.9327, PLN: 1.205 } }

describe('converter', () => {
  it('converts through the base currency both ways', () => {
    expect(convert(bnr, 1, 'EUR', 'RON')).toBeCloseTo(5.3421, 4)
    expect(convert(bnr, 5.3421, 'RON', 'EUR')).toBeCloseTo(1, 6)
    // cross rate: 100 EUR in PLN = 100 * 5.3421 / 1.205
    expect(convert(bnr, 100, 'EUR', 'PLN')).toBeCloseTo(443.33, 2)
  })

  it('returns null when the bank lacks a currency', () => {
    expect(convert(bnr, 1, 'MDL', 'RON')).toBeNull()
  })

  it('reads typed amounts in Romanian and English style', () => {
    expect(parseAmount('1 234,5')).toBe(1234.5)
    expect(parseAmount('1.234,5')).toBe(1234.5)
    expect(parseAmount('1234.5')).toBe(1234.5)
    expect(parseAmount('abc')).toBeNull()
    expect(formatAmount(5.3421, 'RON')).toBe('5,34')
    expect(formatAmount(0.2653, 'RON')).toBe('0,2653')
  })
})

describe('country', () => {
  it('comes from the browser languages, then the time zone, else Romania', () => {
    expect(detectCountry({ languages: ['pl-PL', 'en'] }, 'Europe/Bucharest')).toBe('PL')
    expect(detectCountry({ languages: ['ro'] }, 'Europe/Chisinau')).toBe('MD')
    expect(detectCountry({ languages: ['en'] }, 'Asia/Tokyo')).toBe('RO')
    expect(marketOf('PL').currency).toBe('PLN')
    expect(marketOf('XX').code).toBe('RO')
  })
})
