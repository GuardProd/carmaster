const prefix = 'car-master-'
const cacheName = prefix + 'v12'
const shell = [
  './index.html', './privacy.html', './consent.html', './404.html', './manifest.json',
  './src/app.js', './src/availability.js', './src/booking.js', './src/config.js', './src/icons.js', './src/styles.css',
  './src/supabase.js', './src/supabase-config.js', './src/captcha.js',
  './src/local-store.js', './src/demo-manager.js',
  './assets/brand.svg', './assets/icon-192.png', './assets/icon-512.png', './assets/icon-maskable.png',
  './assets/workshop.webp', './assets/tires.webp', './assets/service.webp',
]
const urlFor = (path) => new URL(path, self.registration.scope)
const shellUrls = new Set(shell.map((path) => urlFor(path).href))
const navigationPaths = new Map([
  [urlFor('./').pathname, urlFor('./index.html').href],
  ...['index.html', 'privacy.html', 'consent.html', '404.html'].map((path) => [urlFor(path).pathname, urlFor(path).href]),
])

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...shellUrls])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith(prefix) && name !== cacheName).map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname === urlFor('./admin').pathname || url.pathname.startsWith(urlFor('./admin/').pathname)) return
  if (url.href === urlFor('./src/supabase-config.js').href) {
    event.respondWith(fetch(request, { cache: 'no-store' }).then(async (response) => {
      if (response.ok) {
        const cache = await caches.open(cacheName)
        await cache.put(request, response.clone())
      }
      return response
    }).catch(() => caches.match(request, { cacheName })))
    return
  }
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName)
      return cache.match(navigationPaths.get(url.pathname) ?? urlFor('./404.html'))
    }))
  } else if (shellUrls.has(url.href)) {
    event.respondWith(caches.open(cacheName).then(async (cache) => (await cache.match(request)) ?? fetch(request)))
  }
})
self.addEventListener('push', (event) => {
  let details
  try { details = event.data?.json() } catch {}
  const validDay = /^\d{4}-\d{2}-\d{2}$/.test(details?.day)
  const validTime = /^\d{2}:\d{2}$/.test(details?.time)
  const date = validDay ? details.day.split('-').reverse().join('.') : ''
  const body = date && validTime ? 'Визит ' + date + ' в ' + details.time : 'Откройте кабинет, чтобы посмотреть запись.'
  event.waitUntil(self.registration.showNotification('Car Master · Новая запись', {
    body, icon: '/assets/icon-192.png', tag: details?.id,
    data: { day: validDay ? details.day : '' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL('/admin/', self.location.origin)
  const day = event.notification.data?.day
  if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) url.searchParams.set('date', day)
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const manager = clients.find((client) => new URL(client.url).pathname.replace(/\/$/, '') === '/admin')
    if (manager) {
      const window = await manager.navigate(url.href).catch(() => null)
      if (window) return window.focus()
    }
    return self.clients.openWindow(url.href)
  })())
})
