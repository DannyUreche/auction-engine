import { describe, expect, it } from 'vitest'
import { categoryOf } from '../localAi.js'

// ImageNet labels (as the MobileNet model returns them) -> our categories
describe('categoryOf', () => {
  it.each([
    ['acoustic guitar', 'INSTRUMENTE_MUZICALE'],
    ['analog clock', 'IMBRACAMINTE_INCALTAMINTE'],
    ['digital watch', 'IMBRACAMINTE_INCALTAMINTE'],
    ['sports car, sport car', 'TRANSPORT'],
    ['mountain bike, all-terrain bike, off-roader', 'SPORT_SANATATE'],
    ['cellular telephone, cellular phone, cellphone, cell, mobile phone', 'TELEFOANE_GADGETURI'],
    ['laptop, laptop computer', 'CALCULATOARE_BIROTICA'],
    ['running shoe', 'IMBRACAMINTE_INCALTAMINTE'],
    ['cowboy hat, ten-gallon hat', 'IMBRACAMINTE_INCALTAMINTE'],
    ['table lamp', 'MOBILA_INTERIOR'],
    ['china cabinet, china closet', 'MOBILA_INTERIOR'],
    ['hatchet', 'DIVERSE'],
    ['teddy, teddy bear', 'LUMEA_COPIILOR'],
    ['tabby, tabby cat', 'DIVERSE'],
    ['tractor', 'AGRICULTURA'],
    ['television, television system', 'AUDIO_VIDEO_FOTO'],
    ['vacuum, vacuum cleaner', 'TEHNICA_UZ_CASNIC'],
  ])('%s -> %s', (label, code) => {
    expect(categoryOf(label)).toBe(code)
  })
})
