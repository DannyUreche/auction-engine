import { useEffect, useState } from 'react'
import { api } from './api.js'

// Progressive Web App helpers: service worker, "install app" prompt and browser push notifications.

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

// The browser fires beforeinstallprompt once per page load; keep it so a button can show it later
let installEvent = null
const installListeners = new Set()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installEvent = event
    installListeners.forEach((listener) => listener(true))
  })
  window.addEventListener('appinstalled', () => {
    installEvent = null
    installListeners.forEach((listener) => listener(false))
  })
}

// Running as the installed app (its own window / home screen icon), not in a browser tab
export function isStandalone() {
  if (typeof window === 'undefined') return false
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
}

// Marker on the links the app itself opens on purpose (notifications, home screen shortcuts): they keep their page
export const LAUNCH_MARKER = 'launch'

// Where the installed app should be when it starts (owner's request 2026-12-05: always the home page, with the
// auctions and the turning carousel). iPhones keep the page the icon was added from and phones may reopen the last
// page, so a fresh start elsewhere goes to "/". Kept as they are: reloads and back/forward, links from another app
// (Android gives them an android-app:// referrer), notification and shortcut links (LAUNCH_MARKER, removed from the
// address) and email links with a token (password reset, email confirmation).
// Returns the address to show instead, or null to leave it.
export function launchTarget({ standalone, navigationType, referrer, pathname, search }) {
  const params = new URLSearchParams(search)
  if (params.has(LAUNCH_MARKER)) {
    params.delete(LAUNCH_MARKER)
    const rest = params.toString()
    return pathname + (rest ? `?${rest}` : '')
  }
  if (!standalone || navigationType !== 'navigate') return null
  if (referrer || pathname === '/' || params.has('token')) return null
  return '/'
}

// Applied once, before React reads the address
export function applyLaunchTarget() {
  if (typeof window === 'undefined') return
  const target = launchTarget({
    standalone: isStandalone(),
    navigationType: performance.getEntriesByType?.('navigation')[0]?.type,
    referrer: document.referrer,
    pathname: location.pathname,
    search: location.search,
  })
  if (target) history.replaceState(history.state, '', target + location.hash)
}

// Which install instructions fit this device: ios | android | samsung | firefox | desktop | other.
// iPhone and iPad never offer an install prompt (only Share -> Add to Home Screen); iPadOS reports itself as a Mac.
export function installPlatform(userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints ?? 0) {
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return 'ios'
  if (/SamsungBrowser/.test(userAgent)) return 'samsung'
  if (/Android/.test(userAgent)) return /Firefox/.test(userAgent) ? 'firefox' : 'android'
  if (/Edg\/|Chrome\//.test(userAgent) && !/Mobile/.test(userAgent)) return 'desktop'
  return 'other'
}

// [canInstall, install()] - canInstall: the browser offers its own install prompt right now (Chrome, Edge, Android)
export function useInstallPrompt() {
  const [canInstall, setCanInstall] = useState(() => installEvent != null)
  useEffect(() => {
    installListeners.add(setCanInstall)
    return () => installListeners.delete(setCanInstall)
  }, [])
  async function install() {
    if (!installEvent) return false
    installEvent.prompt()
    const choice = await installEvent.userChoice.catch(() => null)
    installEvent = null
    setCanInstall(false)
    return choice?.outcome === 'accepted'
  }
  return [canInstall, install]
}

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

// The VAPID public key is base64url; the Push API wants raw bytes
export function urlBase64ToUint8Array(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0))
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker.ready
  return registration.pushManager.getSubscription()
}

export async function isPushEnabled() {
  if (!pushSupported() || Notification.permission !== 'granted') return false
  return (await currentSubscription()) != null
}

export async function enablePush() {
  if (!pushSupported()) throw new Error('Browserul tau nu suporta notificari push.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Ai blocat notificarile pentru acest site (le poti permite din setarile browserului).')
  const { publicKey } = await api('/push/public-key', { auth: false })
  const registration = await navigator.serviceWorker.ready
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }))
  const { endpoint, keys } = subscription.toJSON()
  await api('/push/subscribe', { method: 'POST', body: { endpoint, keys } })
}

export async function disablePush() {
  const subscription = await currentSubscription()
  if (!subscription) return
  await api('/push/unsubscribe', { method: 'POST', body: { endpoint: subscription.endpoint } }).catch(() => {})
  await subscription.unsubscribe()
}

// Signing out: this device stops getting the account's notifications, so a shared computer doesn't show them to the
// next person. In the background with the token of the account that is leaving (the logout doesn't wait for it);
// getRegistration() answers at once even where no service worker was registered (serviceWorker.ready would not).
export function disablePushOnLogout(token) {
  if (!pushSupported()) return Promise.resolve()
  return navigator.serviceWorker
    .getRegistration()
    .then((registration) => registration?.pushManager.getSubscription())
    .then(async (subscription) => {
      if (!subscription) return
      if (token) {
        await fetch('/api/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        }).catch(() => {})
      }
      await subscription.unsubscribe()
    })
    .catch(() => {})
}
