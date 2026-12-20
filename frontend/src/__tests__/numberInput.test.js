import { describe, expect, it } from 'vitest'
import { cleanNumber, fitsNumber } from '../numberInput.js'

describe('number fields', () => {
  it('take digits and one decimal separator', () => {
    expect(fitsNumber('decimal', '1350')).toBe(true)
    expect(fitsNumber('decimal', '12,5')).toBe(true)
    expect(fitsNumber('decimal', '12.5')).toBe(true)
    expect(fitsNumber('decimal', '')).toBe(true)
    expect(fitsNumber('decimal', '12a')).toBe(false)
    expect(fitsNumber('decimal', '1e5')).toBe(false)
    expect(fitsNumber('decimal', '-5')).toBe(false)
    expect(fitsNumber('decimal', '1.2.3')).toBe(false)
    expect(fitsNumber('digits', '123456')).toBe(true)
    expect(fitsNumber('digits', '12.5')).toBe(false)
  })

  it('keep the digits of a pasted text', () => {
    expect(cleanNumber('decimal', '1.350 RON')).toBe('1.350')
    expect(cleanNumber('decimal', 'pret: 12,50 lei.')).toBe('12,50')
    expect(cleanNumber('decimal', 'abc')).toBe('')
    expect(cleanNumber('digits', 'cod 123-456')).toBe('123456')
  })
})
