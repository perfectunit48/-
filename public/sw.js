const SW_VERSION = 'v322';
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
      const range = event.request.headers.get('range');
      // v302: 모집요강은 필요한 부분만(Range) 받음. 저장해 둔 파일이 있으면 그 부분만 잘라 바로 주고, 없으면 서버에서 받음
      if (range) {
        const whole = await cache.match(new Request(event.request.url));
        const m = /^bytes=(\d+)-(\d*)$/.exec(range);
        if (whole && m) {
          const buf = await whole.arrayBuffer();
          const start = Number(m[1]);
          const end = m[2] ? Math.min(Number(m[2]), buf.byteLength - 1) : buf.byteLength - 1;
          if (start < buf.byteLength) {
            return new Response(buf.slice(start, end + 1), { status: 206, headers: { 'Content-Type': 'application/pdf', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`, 'Content-Length': String(end - start + 1) } });
          }
        }
        return fetch(event.request);
      }
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const res = await fetch(event.request);
      // 받는 대로 바로 화면에 넘기고(다 받을 때까지 기다리지 않음), 저장은 뒤에서
      if (res && res.ok && res.status === 200) {
        event.waitUntil(cache.put(event.request, res.clone()).catch(() => {}));
      }
      return res;
    })());
    return;
  }
  if (url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/sw.js') {
    // 화면은 늘 서버에서 먼저 받음. 서버가 9초 넘게 늦으면(오래 쉬다 깨어날 때) 저장된 화면을 먼저 보여 주되,
    // 서버 응답은 끝까지 기다렸다가 받는 즉시 화면에 "새로 불러오기"를 알림 (사용자 요청 2026-12-12)
    const isPage = url.pathname !== '/sw.js';
    const net = fetch(event.request, { cache: 'no-cache' }).then(async (res) => {
      if (isPage && res && res.ok) {
        try { const c = await caches.open(CACHE_NAME); await c.put(event.request, res.clone()); } catch (e) {}
      }
      return res;
    });
    let servedCache = false;
    event.respondWith((async () => {
      const timer = new Promise((resolve) => setTimeout(() => resolve('timeout'), 9000));
      try {
        const first = await Promise.race([net, timer]);
        if (first !== 'timeout') return first;
        const cached = isPage ? await caches.match(event.request) : null;
        if (cached) { servedCache = true; return cached; }
        return await net;
      } catch (e) {
        const cached = await caches.match(event.request);
        return cached || fetch(event.request);
      }
    })());
    if (isPage) {
      event.waitUntil(net.then(async (res) => {
        if (!servedCache || !res || !res.ok) return;
        const clients = await self.clients.matchAll({ type: 'window' });
        clients.forEach((c) => { try { c.postMessage({ type: 'SW_PAGE_FRESH' }); } catch (e) {} });
      }).catch(() => {}));
    }
    return;
  }
  if (url.origin === self.location.origin && (url.pathname === '/app.css' || url.pathname === '/app.js' || url.pathname === '/site.css')) {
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

// 푸시 알림(2026-12-15): 서버가 보낸 알림을 폰 알림으로 띄우고, 누르면 앱을 엶
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { title: '과외 학생 관리', body: event.data ? event.data.text() : '' }; }
  const title = String(d.title || '과외 학생 관리').slice(0, 60);
  event.waitUntil(self.registration.showNotification(title, {
    body: String(d.body || '').slice(0, 160),
    tag: String(d.tag || 'sm').slice(0, 80),
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: '/' }
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) { if ('focus' in c) { try { return await c.focus(); } catch (e) {} } }
    if (self.clients.openWindow) return self.clients.openWindow('/');
  })());
});
