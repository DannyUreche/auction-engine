import { describe, expect, it } from 'vitest'
import { createLookup } from '../domTranslate.js'
import en from '../translations/en.js'

describe('createLookup', () => {
  const lookup = createLookup({
    'Cauta in licitatii': 'Search the auctions',
    '{0} rezultate': '{0} results',
    'Imi pare rau, {0} e prea putin. Sub {1} nu pot sa-l dau.': "Sorry, {0} is too little. I can't sell it under {1}.",
    '{0} {1}': 'never used',
    '{shown} din {total}': '{shown} of {total}',
    'se termina in {0}': 'ends in {0}',
    zile: 'days',
    ore: 'hours',
  })

  it('finds exact texts, ignoring extra spaces', () => {
    expect(lookup('Cauta in licitatii')).toBe('Search the auctions')
    expect(lookup('  Cauta   in licitatii ')).toBe('Search the auctions')
  })

  it('fills the numbers and prices of a pattern', () => {
    expect(lookup('12 rezultate')).toBe('12 results')
    expect(lookup('Imi pare rau, 106,99 RON e prea putin. Sub 175,00 RON nu pot sa-l dau.')).toBe(
      "Sorry, 106,99 RON is too little. I can't sell it under 175,00 RON.",
    )
  })

  it('leaves unknown text, numbers and too general patterns alone', () => {
    expect(lookup('Bicicleta de oras Pegas')).toBeNull()
    expect(lookup('205,00 RON')).toBeNull()
    expect(lookup('ceva altceva')).toBeNull()
  })

  it('does not let a short pattern swallow a whole sentence', () => {
    expect(lookup('3 din 12')).toBe('3 of 12')
    expect(lookup('Il adaugi din Contul meu, la sectiunea Colectii, si apoi il poti trimite oricui')).toBeNull()
  })

  it('translates the units inside a placeholder and the months of dates', () => {
    expect(lookup('se termina in 2 zile 4 ore')).toBe('ends in 2 days 4 hours')
    expect(lookup('3 mai')).toBe('3 May')
    expect(lookup('23 aprilie - 3 mai')).toBe('23 April - 3 May')
    expect(lookup('26 noiembrie 2026, 14:30')).toBe('26 November 2026, 14:30')
    expect(lookup('mai multe')).toBeNull()
  })

  it('has no dictionary entry without an English text', () => {
    for (const [ro, english] of Object.entries(en)) expect(english, ro).toMatch(/\S/)
  })
})
