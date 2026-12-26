const version = 'krikbuzz-v4'
const shell = [
  '/',
  '/main.js',
  '/mic.js',
  '/main.css',
  '/stadium.jpg',
  '/ball.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.webmanifest',
  '/plus-jakarta-sans-latin-wght-normal.woff2'
]
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(shell))
      .then(() => self.skipWaiting())
  )
)
self.addEventListener('push', (event) => {
  const { title, body, seq } = event.data.json()
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      tag: 'wicket-' + seq
    })
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const match = windows.find((client) => new URL(client.url).pathname === '/')
      return match ? match.focus() : self.clients.openWindow('/')
    })
  )
})
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('krikbuzz-') && k !== version)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  )
)
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (
    url.origin !== self.location.origin ||
    !shell.includes(url.pathname) ||
    e.request.method !== 'GET'
  )
    return
  // Clone before the page can consume the response. Never cache API responses.
  const network = fetch(e.request)
  e.waitUntil(
    network
      .then((res) => {
        if (!res.ok) return
        const copy = res.clone()
        return caches.open(version).then((cache) => cache.put(url.pathname, copy))
      })
      .catch(() => {})
  )
  e.respondWith(
    network
      .then(async (res) => (res.ok ? res : (await caches.match(url.pathname)) || res))
      .catch(() => caches.match(url.pathname))
  )
})
