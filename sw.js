const CACHE = 'study-v30'
const SHELL = [
  '/',
  '/index.html',
  '/css/style.css',
  '/offline.html',
  '/js/app.js', '/js/config.js', '/js/data.js', '/js/parser.js',
  '/js/renderer.js', '/js/state.js', '/js/theme.js',
  '/js/sim.js', '/js/labs.js', '/js/widgets.js',
  '/js/widget-dom.js', '/js/widgets-sec.js', '/js/widgets-web.js',
  '/js/search.js', '/js/sidebar.js',
  '/js/sounds.js', '/js/pomodoro.js',
  '/vendor/katex/dist/katex.min.css',
  '/vendor/katex/dist/katex.min.js',
  '/vendor/katex/dist/contrib/auto-render.min.js',
  '/vendor/highlightjs/highlight.min.js',
  '/vendor/highlightjs/gruvbox-dark.min.css',
]

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)

  // Network-first for chapters and images: edits show on reload,
  // cache is only the offline fallback (no more version bumps for content).
  // /diagrams/ is in the same branch as /subjects/ because a diagram is content
  // too — it is drawn by hand next to the card that shows it, so it must show
  // an edit on reload and fall back to the cache when the box is offline.
  if (url.pathname.startsWith('/subjects/') || url.pathname.startsWith('/diagrams/')) {
    e.respondWith(
      fetch(e.request).then(res => {
        if (res.ok) {
          const clone = res.clone()
          caches.open(CACHE).then(c => c.put(e.request, clone))
        }
        return res
      }).catch(() => caches.match(e.request).then(cached => cached || caches.match('/offline.html')))
    )
    return
  }

  // Offline fallback for page navigations
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).catch(() => caches.match('/offline.html'))
    )
    return
  }
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok && url.origin === self.location.origin) {
          const clone = res.clone()
          caches.open(CACHE).then(c => c.put(e.request, clone))
        }
        return res
      })
      .catch(() => caches.match(e.request))
  )
})
