// Offline start: hashed assets come from the cache, the page itself from the network first.
const CACHE = 'study-desk-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith('/study-desk/')) return
  const hashed = url.pathname.includes('/assets/')
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    // Every page address is the same app, so they share one cached copy.
    const key = e.request.mode === 'navigate' ? '/study-desk/' : e.request
    const hit = await cache.match(key)
    if (hashed && hit) return hit
    try {
      const res = await fetch(e.request)
      if (res.ok) {
        await cache.put(key, res.clone())
        if (e.request.mode === 'navigate') e.waitUntil(prune(cache, res.clone()))
      }
      return res
    } catch (err) {
      if (hit) return hit
      throw err
    }
  })())
})
// Drops script and style files that the newest build no longer lists.
async function prune(cache, page) {
  const html = await page.text()
  const main = html.match(/assets\/index-[\w-]+\.js/)?.[0]
  if (!main) return
  const old = await cache.match('build')
  if (old && (await old.text()) === main) return
  for (const req of await cache.keys()) if (req.url.includes('/assets/') && !html.includes(req.url.split('/study-desk/')[1])) await cache.delete(req)
  await cache.put('build', new Response(main))
}
