// Service worker: makes the site installable, shows an offline page and receives push notifications.
const CACHE = 'licitatii-v2'
const OFFLINE_URL = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([OFFLINE_URL, '/icon-192.png'])))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

// Only page navigations are handled (network first, offline page as fallback);
// API calls and assets go straight to the network, so data is never stale.
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE_URL)))
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data?.text() }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Licitatii.live', {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: data.url || '/' },
    }),
  )
})

// Clicking a notification focuses an open tab (navigating it to the link) or opens a new one
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  // launch=1: the app keeps this page when it starts (see launchTarget in src/pwa.js)
  const link = new URL(event.notification.data?.url || '/', self.location.origin)
  link.searchParams.set('launch', '1')
  const url = link.pathname + link.search + link.hash
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((tabs) => {
      const tab = tabs.find((client) => new URL(client.url).origin === self.location.origin)
      if (tab) return tab.focus().then(() => tab.navigate(url))
      return self.clients.openWindow(url)
    }),
  )
})
