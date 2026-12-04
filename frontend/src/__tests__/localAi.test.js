import { describe, expect, it } from 'vitest'
import { categoryOf, subcategoryOf } from '../localAi.js'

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
    ['tabby, tabby cat', 'ANIMALE_PLANTE'],
    ['curly-coated retriever', 'ANIMALE_PLANTE'],
    ['hotdog, hot dog, red hot', 'DIVERSE'],
    ['dogsled, dog sled, dog sleigh', 'DIVERSE'],
    ['motor scooter, scooter', 'TRANSPORT'],
    ['pot, flowerpot', 'ANIMALE_PLANTE'],
    ['tractor', 'AGRICULTURA'],
    ['television, television system', 'AUDIO_VIDEO_FOTO'],
    ['vacuum, vacuum cleaner', 'TEHNICA_UZ_CASNIC'],
  ])('%s -> %s', (label, code) => {
    expect(categoryOf(label)).toBe(code)
  })
})

// ... and, where the label is precise enough, to a group / subcategory of that category
describe('subcategoryOf', () => {
  it.each([
    ['running shoe', 'incaltaminte-adidasi'],
    ['laptop, laptop computer', 'laptopuri-toate'],
    ['sports car, sport car', 'autoturisme-coupe-si-cabrio'],
    ['acoustic guitar', 'chitare-chitare-acustice'],
    ['electric guitar', 'chitare-chitare-electrice'],
    ['waffle iron', 'electrocasnice-de-bucatarie'],
    ['iron, smoothing iron', 'ingrijirea-casei-fiare-de-calcat'],
    ['golden retriever', 'caini-toate'],
    ['tabby, tabby cat', 'pisici-toate'],
    ['television, television system', 'televizoare'],
    ['cellular telephone, cellular phone, cellphone, cell, mobile phone', 'telefoane-mobile-smartphone-uri'],
    // nothing the photo can tell: a coat could be for men or women, a hatchet has no category
    ['trench coat', null],
    ['hatchet', null],
  ])('%s -> %s', (label, slug) => {
    expect(subcategoryOf(label)).toBe(slug)
  })

  it('only answers inside the given category', () => {
    expect(subcategoryOf('laptop, laptop computer', 'TELEFOANE_GADGETURI')).toBeNull()
  })
})
