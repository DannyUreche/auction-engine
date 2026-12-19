import { afterEach, describe, expect, it, vi } from 'vitest'
import { disablePushOnLogout, installPlatform, launchTarget, urlBase64ToUint8Array } from '../pwa.js'

describe('urlBase64ToUint8Array', () => {
  it('decodes base64url without padding (VAPID public keys)', () => {
    // "hello?" -> base64 "aGVsbG8/" -> base64url "aGVsbG8_"
    expect(Array.from(urlBase64ToUint8Array('aGVsbG8_'))).toEqual([104, 101, 108, 108, 111, 63])
    // "hi" -> "aGk=" -> without padding "aGk"
    expect(Array.from(urlBase64ToUint8Array('aGk'))).toEqual([104, 105])
  })
})

describe('installPlatform', () => {
  const ua = {
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
    ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
    samsung: 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36',
    firefox: 'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0',
    edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0',
    firefoxDesktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
  }

  it('sends iPhones and iPads (which report a Mac with touch) to the Share steps', () => {
    expect(installPlatform(ua.iphone, 5)).toBe('ios')
    expect(installPlatform(ua.iphoneChrome, 5)).toBe('ios')
    expect(installPlatform(ua.ipad, 5)).toBe('ios')
    expect(installPlatform(ua.ipad, 0)).toBe('other') // a real Mac with Safari
  })

  it('tells the Android browsers and desktop browsers apart', () => {
    expect(installPlatform(ua.android, 5)).toBe('android')
    expect(installPlatform(ua.samsung, 5)).toBe('samsung')
    expect(installPlatform(ua.firefox, 5)).toBe('firefox')
    expect(installPlatform(ua.edge, 0)).toBe('desktop')
    expect(installPlatform(ua.firefoxDesktop, 0)).toBe('other')
  })
})

describe('launchTarget', () => {
  const start = (over) => launchTarget({ standalone: true, navigationType: 'navigate', referrer: '', pathname: '/items/7', search: '', ...over })

  it('starts the installed app on the home page', () => {
    expect(start()).toBe('/')
    expect(start({ pathname: '/account', search: '?tab=wallet' })).toBe('/')
    expect(start({ pathname: '/' })).toBeNull()
  })

  it('leaves the browser, reloads, back/forward and links from other apps alone', () => {
    expect(start({ standalone: false })).toBeNull()
    expect(start({ navigationType: 'reload' })).toBeNull()
    expect(start({ navigationType: 'back_forward' })).toBeNull()
    expect(start({ referrer: 'android-app://com.whatsapp/' })).toBeNull()
    expect(start({ pathname: '/reset-password', search: '?token=abc' })).toBeNull()
  })

  it('keeps the page of notifications and shortcuts and drops their marker', () => {
    expect(start({ pathname: '/live', search: '?launch=1' })).toBe('/live')
    expect(start({ pathname: '/account', search: '?tab=orders&launch=1' })).toBe('/account?tab=orders')
    expect(start({ standalone: false, pathname: '/items/7', search: '?launch=1' })).toBe('/items/7')
  })
})

describe('disablePushOnLogout', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("tells the server with the leaving account's token and drops this device's subscription", async () => {
    const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', unsubscribe: vi.fn(async () => true) }
    vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => subscription } }) } })
    vi.stubGlobal('window', { PushManager() {}, Notification() {} })
    const fetchMock = vi.fn(async () => ({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    await disablePushOnLogout('jwt-ana')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/push/unsubscribe',
      expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer jwt-ana' }), body: JSON.stringify({ endpoint: subscription.endpoint }) }),
    )
    expect(subscription.unsubscribe).toHaveBeenCalled()
  })

  it('does nothing without push or without a subscription', async () => {
    vi.stubGlobal('navigator', {})
    await expect(disablePushOnLogout('x')).resolves.toBeUndefined()

    vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => undefined } })
    vi.stubGlobal('window', { PushManager() {}, Notification() {} })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await disablePushOnLogout('x')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
