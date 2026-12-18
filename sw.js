const CACHE = 'album-v3';
//coment
self.addEventListener('install', e => {
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k !== CACHE).map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET') return;

  // Ignorar peticiones que no sean del mismo origen
  if (!request.url.startsWith(self.location.origin)) return;

  // Estrategia network-first para todo:
  // si hay internet, trae siempre lo último y actualiza la caché;
  // si no hay internet, usa la última copia guardada.
  e.respondWith(
    fetch(request)
      .then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(request, copy));
        }
        return res;
      })
      .catch(() => caches.match(request))
  );
});