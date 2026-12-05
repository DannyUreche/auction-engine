import { describe, expect, it } from 'vitest'
import { jpegInfo, preparePhoto, stripJpegMetadata } from '../photoPrep.js'

const seg = (marker, payload) => [0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff, ...payload]
const text = (s) => [...s].map((c) => c.charCodeAt(0))

// EXIF block: TIFF header (big or little endian), one IFD with the orientation tag and a fake GPS pointer
function exif(orientation, little = false) {
  const u16 = (v) => (little ? [v & 0xff, v >> 8] : [v >> 8, v & 0xff])
  const u32 = (v) => (little ? [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24] : [v >>> 24, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff])
  const entry = (tag, type, value) => [...u16(tag), ...u16(type), ...u32(1), ...u16(value), 0, 0]
  return [
    ...text('Exif'), 0, 0,
    ...(little ? text('II') : text('MM')), ...u16(42), ...u32(8),
    ...u16(2), ...entry(0x0112, 3, orientation), ...entry(0x8825, 4, 0), ...u32(0),
  ]
}

const SOF = seg(0xc0, [8, 0x0b, 0xb8, 0x0f, 0xa0, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]) // 4000 x 3000
const SMALL_SOF = seg(0xc0, [8, 0x03, 0x00, 0x04, 0x00, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]) // 1024 x 768
const PIXELS = [...seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd9]
const ICC = seg(0xe2, [...text('ICC_PROFILE'), 0, 1, 1, 9, 9, 9])

function jpeg(sof, ...extra) {
  return new Uint8Array([0xff, 0xd8, ...seg(0xe0, [...text('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]), ...extra, ...sof, ...PIXELS])
}

describe('jpegInfo', () => {
  it('reads the size and the EXIF rotation in both byte orders', () => {
    expect(jpegInfo(jpeg(SOF))).toEqual({ width: 4000, height: 3000, orientation: 1 })
    expect(jpegInfo(jpeg(SOF, ...seg(0xe1, exif(6))))).toEqual({ width: 4000, height: 3000, orientation: 6 })
    expect(jpegInfo(jpeg(SMALL_SOF, ...seg(0xe1, exif(8, true))))).toEqual({ width: 1024, height: 768, orientation: 8 })
  })

  it('refuses what is not a readable JPEG', () => {
    expect(jpegInfo(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull()
    expect(jpegInfo(jpeg(SOF).slice(0, 30))).toBeNull()
  })
})

describe('stripJpegMetadata', () => {
  it('cuts out EXIF/GPS, XMP, IPTC and comments and copies everything else byte for byte', () => {
    const original = jpeg(SMALL_SOF, ...seg(0xe1, exif(1)), ...seg(0xe1, text('http://ns.adobe.com/xap/1.0/')),
      ...seg(0xed, text('Photoshop 3.0')), ...seg(0xfe, text('my home')), ...ICC)
    const clean = stripJpegMetadata(original)
    expect(clean).toEqual(jpeg(SMALL_SOF, ...ICC)) // the colour profile and the compressed pixels stay
    expect(jpegInfo(clean)).toEqual({ width: 1024, height: 768, orientation: 1 })
  })

  it('returns the same bytes when there is nothing to remove', () => {
    const original = jpeg(SMALL_SOF, ...ICC)
    expect(stripJpegMetadata(original)).toBe(original)
  })
})

describe('preparePhoto', () => {
  it('sends GIFs and anything outside a browser unchanged', async () => {
    const gif = { type: 'image/gif', name: 'a.gif' }
    expect(await preparePhoto(gif)).toBe(gif)
  })
})
