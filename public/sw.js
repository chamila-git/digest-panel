// Network first for the app shell, so a new release shows on the next open.
// The cache only serves the shell when the phone is offline. Data is never cached.
const VERSION = '__APP_VERSION__'
const SHELL = __SHELL__
const [BASE_PATH] = SHELL
const CACHE_PREFIX = `digest-shell:${BASE_PATH}:`
const CACHE = CACHE_PREFIX + VERSION

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => (key.startsWith(CACHE_PREFIX) && key !== CACHE)
      || (BASE_PATH === '/' && /^digest-shell-[a-f0-9]{12}$/.test(key))).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const isPage = request.mode === 'navigate' && (url.pathname === BASE_PATH || url.pathname === BASE_PATH + 'index.html')
  if (!isPage && !SHELL.includes(url.pathname)) return
  const cacheKey = isPage ? BASE_PATH : request
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(cacheKey, copy))
        }
        return response
      })
      .catch(() => caches.open(CACHE).then((cache) => cache.match(cacheKey)))
  )
})
