const version = 'krikbuzz-v1'
const shell = [
  '/',
  '/main.js',
  '/main.css',
  '/stadium.jpg',
  '/ball.svg',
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
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) caches.open(version).then((c) => c.put(url.pathname, res.clone()))
        return res
      })
      .catch(() => caches.match(url.pathname))
  )
})
