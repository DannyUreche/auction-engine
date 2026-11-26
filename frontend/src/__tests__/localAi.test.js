import { describe, expect, it } from 'vitest'
import { categoryOf } from '../localAi.js'

// ImageNet labels (as the MobileNet model returns them) -> our categories
describe('categoryOf', () => {
  it.each([
    ['acoustic guitar', 'CARTI_MUZICA'],
    ['analog clock', 'CEASURI_BIJUTERII'],
    ['digital watch', 'CEASURI_BIJUTERII'],
    ['sports car, sport car', 'VEHICULE'],
    ['mountain bike, all-terrain bike, off-roader', 'SPORT'],
    ['cellular telephone, cellular phone, cellphone, cell, mobile phone', 'ELECTRONICE'],
    ['laptop, laptop computer', 'ELECTRONICE'],
    ['running shoe', 'MODA'],
    ['cowboy hat, ten-gallon hat', 'MODA'],
    ['table lamp', 'CASA_GRADINA'],
    ['china cabinet, china closet', 'CASA_GRADINA'],
    ['hatchet', 'ALTELE'],
    ['teddy, teddy bear', 'ARTA_COLECTII'],
    ['tabby, tabby cat', 'ALTELE'],
  ])('%s -> %s', (label, code) => {
    expect(categoryOf(label)).toBe(code)
  })
})
