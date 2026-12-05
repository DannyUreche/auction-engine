// Prepares a photo in the browser before it is uploaded (owner's rule 2026-12-05: the stored photo must look
// identical to the user's own):
// - a JPEG that is already small enough and upright keeps every pixel: only the hidden metadata segments are cut
//   out (EXIF with the GPS position of the user's home, the camera's own thumbnail, XMP, IPTC, comments); the
//   colour profile stays, so colours don't change either;
// - a bigger photo (phone cameras: 12-50 megapixels, 3-20 MB) or a sideways one (rotation written in EXIF) is
//   drawn upright at MAX_SIDE pixels on its longer side and saved at high quality (no visible difference on any
//   screen, ~10x smaller); drawing it again leaves the metadata behind as well;
// - GIFs (maybe animated) and other small PNG/WebP pictures are sent unchanged.
// When anything fails the original file is sent and the server's own checks apply.

export const MAX_SIDE = 2048
export const QUALITY = 0.95 // ~40 dB PSNR even on a noisy 12 MP photo: no visible difference
export const UPLOAD_LIMIT = 5 * 1024 * 1024 // the server's limit per photo

const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff

// Walks the JPEG segments up to the image data (SOS). Returns null for a file that doesn't parse.
function segments(bytes) {
  const list = []
  let at = 2
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]
    if (marker === 0xff) { at++; continue } // fill byte
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue } // no length
    const length = (bytes[at + 2] << 8) | bytes[at + 3]
    if (length < 2 || at + 2 + length > bytes.length) return null
    list.push({ marker, start: at, end: at + 2 + length })
    if (marker === 0xda) return list // image data follows: everything after it is copied as it is
    at += 2 + length
  }
  return null
}

const ascii = (bytes, from, text) => [...text].every((c, i) => bytes[from + i] === c.charCodeAt(0))

// EXIF orientation 1-8 from an APP1 "Exif" segment (1 when absent)
function exifOrientation(bytes, seg) {
  const tiff = seg.start + 10
  if (!ascii(bytes, seg.start + 4, 'Exif')) return 1
  const little = bytes[tiff] === 0x49
  const u16 = (o) => (little ? bytes[o] | (bytes[o + 1] << 8) : (bytes[o] << 8) | bytes[o + 1])
  const u32 = (o) => (little
    ? bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)
    : (bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0
  const ifd = tiff + u32(tiff + 4)
  if (ifd + 2 > seg.end) return 1
  const count = u16(ifd)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > seg.end) break
    if (u16(entry) === 0x0112) {
      const value = u16(entry + 8)
      return value >= 1 && value <= 8 ? value : 1
    }
  }
  return 1
}

// {width, height, orientation} of a JPEG, or null when it doesn't parse
export function jpegInfo(bytes) {
  if (!isJpeg(bytes)) return null
  const list = segments(bytes)
  if (!list) return null
  let orientation = 1
  let size = null
  for (const seg of list) {
    if (seg.marker === 0xe1) orientation = Math.max(orientation, exifOrientation(bytes, seg))
    // SOF0-SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size
    if (seg.marker >= 0xc0 && seg.marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(seg.marker)) {
      size = { height: (bytes[seg.start + 5] << 8) | bytes[seg.start + 6], width: (bytes[seg.start + 7] << 8) | bytes[seg.start + 8] }
    }
  }
  return size && size.width > 0 && size.height > 0 ? { ...size, orientation } : null
}

// The same JPEG without APP1 (EXIF, XMP), APP13 (IPTC) and comments: the compressed pixels are copied byte for byte
export function stripJpegMetadata(bytes) {
  const list = segments(bytes)
  if (!list) return null
  const drop = list.filter((s) => s.marker === 0xe1 || s.marker === 0xed || s.marker === 0xfe)
  if (drop.length === 0) return bytes
  const out = new Uint8Array(bytes.length - drop.reduce((sum, s) => sum + s.end - s.start, 0))
  let from = 0
  let to = 0
  for (const s of drop) {
    out.set(bytes.subarray(from, s.start), to)
    to += s.start - from
    from = s.end
  }
  out.set(bytes.subarray(from), to)
  return out
}

const renamed = (name, type) => {
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type]
  return ext ? name.replace(/\.[^.]*$/, '') + '.' + ext : name
}

// Draws the photo upright (browsers apply the EXIF rotation to <img>) at most MAX_SIDE pixels on its longer side
async function redraw(file, type) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const width = Math.max(1, Math.round(img.naturalWidth * scale))
    const height = Math.max(1, Math.round(img.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    if (type === 'image/jpeg') {
      ctx.fillStyle = '#fff' // JPEG has no transparency: transparent parts become white, not black
      ctx.fillRect(0, 0, width, height)
    }
    ctx.drawImage(img, 0, 0, width, height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY))
    canvas.width = canvas.height = 0
    return blob
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Dimensions of a non-JPEG picture (PNG/WebP), read by the browser
async function pictureSize(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { width: img.naturalWidth, height: img.naturalHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function preparePhoto(file) {
  if (file.type === 'image/gif' || typeof document === 'undefined') return file
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (isJpeg(bytes)) {
      const info = jpegInfo(bytes)
      if (info && info.orientation === 1 && Math.max(info.width, info.height) <= MAX_SIDE) {
        const clean = stripJpegMetadata(bytes)
        if (clean) return clean === bytes ? file : new File([clean], file.name, { type: 'image/jpeg' })
      }
    } else {
      const size = await pictureSize(file)
      if (Math.max(size.width, size.height) <= MAX_SIDE && file.size <= UPLOAD_LIMIT) return file
    }
    // PNG stays PNG (lossless, keeps transparency) unless that is still over the limit; photos are JPEG/WebP
    let blob = await redraw(file, file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg')
    if (blob && blob.size > UPLOAD_LIMIT && blob.type !== 'image/jpeg') blob = await redraw(file, 'image/jpeg')
    if (!blob || blob.size === 0) return file
    return new File([blob], renamed(file.name, blob.type), { type: blob.type })
  } catch {
    return file
  }
}
