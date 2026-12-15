const CACHE_NAME = 'starward-pwa-v4';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(['./', './index.html', './manifest.webmanifest', './icon.svg', './apple-touch-icon.png']).catch(() => {})
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 网络优先 + 离线缓存兜底：导航请求显式绕过 HTTP 磁盘缓存确保第一时间加载最新构建；离线仅对页面导航兜底 index.html
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isNav = req.mode === 'navigate';
  const netPromise = isNav ? fetch(req, { cache: 'no-cache' }) : fetch(req);

  event.respondWith(
    netPromise
      .then((res) => {
        if (res && res.status === 200 && (url.origin === self.location.origin || url.hostname.includes('fonts.'))) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (isNav) return caches.match('./index.html');
          return Response.error();
        })
      )
  );
});
