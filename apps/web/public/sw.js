// Service worker propio de Cartio (ADR 0013, RNF-06, RNF-10). Alcance: `/`.
//
// Lista cerrada de lo que se guarda:
// - `/_next/static/*`: archivos con hash en el nombre, que no cambian; se guardan al usarlos.
// - `/offline.html`: la página "Sin conexión", precargada al instalar.
// Nada más. Nunca respuestas de `/api` ni pantallas: así no puede quedar en caché un dato de un
// usuario para otro. `/api` va siempre por red y el SW ni siquiera lo intercepta.

const VERSION = 'v1';
const CACHE = `cartio-${VERSION}`;
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('cartio-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkOrOffline(request));
  }
});

/** Caché primero; si no está, red y se guarda (solo respuestas 200 del propio sitio). */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    await cache.put(request, response.clone());
  }
  return response;
}

/** Navegaciones: siempre por red; sin red, la página "Sin conexión". No se guarda la pantalla. */
async function networkOrOffline(request) {
  try {
    return await fetch(request);
  } catch {
    const offline = await caches.match(OFFLINE_URL);
    return offline ?? Response.error();
  }
}
