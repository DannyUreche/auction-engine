import { describe, expect, it } from 'vitest'
import { scrollNeeded, sideShift } from '../keepInView.js'

describe('sideShift', () => {
  it('leaves a popup that fits where it is', () => {
    expect(sideShift(20, 244, 390)).toBe(0)
    expect(sideShift(8, 382, 390)).toBe(0)
  })

  it('moves a menu that runs off the left side to the right', () => {
    // the /cauta sort menu: 224 px wide, aligned to the right edge of a button that ends at 150 px
    expect(sideShift(150 - 224, 150, 390)).toBe(8 - (150 - 224))
  })

  it('moves a menu that runs off the right side to the left', () => {
    expect(sideShift(200, 456, 390)).toBe(390 - 8 - 456)
  })

  it('puts a popup wider than the screen against the left margin', () => {
    expect(sideShift(40, 400, 300)).toBe(8 - 40)
    expect(sideShift(-30, 330, 300)).toBe(38)
  })
})

describe('scrollNeeded', () => {
  it('does not scroll for a popup that shows', () => {
    expect(scrollNeeded({ top: 300, bottom: 500 }, 64, 780)).toBe(0)
  })

  it('scrolls a popup out from under the bottom bar', () => {
    // the sort menu opened at 690..922 on a phone whose bottom bar starts at 780
    expect(scrollNeeded({ top: 690, bottom: 922 }, 64, 780)).toBe(922 - 772)
  })

  it('never pushes the top of a tall popup under the header', () => {
    expect(scrollNeeded({ top: 200, bottom: 1400 }, 64, 780)).toBe(200 - 72)
  })
})
