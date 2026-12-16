const CACHE_NAME = 'muse-shell-v2'

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const response = await fetch('/')
    if (!response.ok) throw new Error(`Unable to cache the MUSE app shell: ${response.status}`)
    const html = await response.clone().text()
    const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)]
      .map((match) => new URL(match[1], self.location.origin).pathname)
    const cache = await caches.open(CACHE_NAME)
    await cache.addAll([
      '/',
      '/manifest.webmanifest',
      '/muse-mark.svg',
      '/apple-touch-icon.png',
      '/pwa-192.png',
      '/pwa-512.png',
      ...assets,
    ])
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => key.startsWith('muse-') && key !== CACHE_NAME).map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME)
          await cache.put('/', response.clone())
          await cache.put(request, response.clone())
        }
        return response
      } catch {
        return (await caches.match(request, { ignoreVary: true })) || (await caches.match('/', { ignoreVary: true }))
      }
    })())
    return
  }

  event.respondWith((async () => {
    try {
      const response = await fetch(request)
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE_NAME)
        await cache.put(request, response.clone())
      }
      return response
    } catch {
      const cached = await caches.match(request, { ignoreVary: true })
      if (cached) return cached
      throw new Error(`MUSE asset unavailable offline: ${url.pathname}`)
    }
  })())
})

self.addEventListener('push', (event) => {
  if (!event.data) return

  let payload
  try {
    payload = event.data.json()
  } catch (error) {
    console.error('Received an unreadable MUSE push payload.', error)
    return
  }

  const title = payload.title || 'A little moment for you'
  const options = {
    body: payload.body || 'Take a breath and come back to yourself.',
    icon: '/pwa-192.png',
    badge: '/pwa-192.png',
    tag: payload.tag || undefined,
    data: { url: payload.url || '/' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => client.url === target)
      return existing ? existing.focus() : self.clients.openWindow(target)
    }),
  )
})
