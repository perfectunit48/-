const SW_VERSION = 'v194';
const CACHE_NAME = 'student-mgr-' + SW_VERSION;
const PDF_CACHE_NAME = 'sm-pdf-cache-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== PDF_CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => {
        clients.forEach((c) => {
          try { c.postMessage({ type: 'SW_UPDATED', version: SW_VERSION }); } catch (e) {}
        });
      })
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname === '/api/pdf-proxy') {
    event.respondWith((async () => {
      const cache = await caches.open(PDF_CACHE_NAME);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const res = await fetch(event.request);
      if (res && res.ok) {
        try { await cache.put(event.request, res.clone()); } catch (e) {}
      }
      return res;
    })());
    return;
  }
  if (url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/sw.js') {
    event.respondWith((async () => {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => ctrl.abort(), 9000) : null;
      try {
        // no-store는 ETag 재검증을 건너뛰어 매번 전체 페이지를 내려받음 → no-cache로 304 재사용 (Render 대역폭 절약)
        const res = await fetch(event.request, ctrl ? { cache: 'no-cache', signal: ctrl.signal } : { cache: 'no-cache' });
        if (tid) clearTimeout(tid);
        if (res && res.ok && url.pathname !== '/sw.js') {
          try { const c = await caches.open(CACHE_NAME); await c.put(event.request, res.clone()); } catch (e) {}
        }
        return res;
      } catch (e) {
        if (tid) clearTimeout(tid);
        const cached = await caches.match(event.request);
        return cached || fetch(event.request);
      }
    })());
    return;
  }
  if (url.origin === self.location.origin && url.pathname === '/app.css') {
    // 화면 CSS는 오프라인에서도 열리도록 받아 둠 (?v= 가 바뀌면 새로 받음)
    event.respondWith((async () => {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      const res = await fetch(event.request);
      if (res && res.ok) { try { const c = await caches.open(CACHE_NAME); await c.put(event.request, res.clone()); } catch (e) {} }
      return res;
    })());
    return;
  }
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});
