import { describe, expect, it } from 'vitest'
import { toBase64Url, toBuffer } from '../passkeys.js'

describe('passkeys base64url', () => {
  it('round-trips binary data without padding or + /', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255, 62, 63])
    const text = toBase64Url(bytes.buffer)
    expect(text).not.toMatch(/[+/=]/)
    expect(new Uint8Array(toBuffer(text))).toEqual(bytes)
  })

  it('reads what the server sends', () => {
    // "hello?" in base64url is aGVsbG8_
    expect(new TextDecoder().decode(toBuffer('aGVsbG8_'))).toBe('hello?')
  })
})
