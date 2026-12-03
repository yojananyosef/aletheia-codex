/* Aletheia Codex — service worker (vanilla, sin dependencias).
 *
 * - Navegaciones: network-first con fallback a la copia cacheada.
 * - Mismo origen (assets, fragmentos y JSON gzip): stale-while-revalidate,
 *   así el contenido ya visitado sigue disponible sin conexión.
 *
 * El prefijo propio evita borrar las cachés de los demás sitios de Aletheia
 * que comparten el origen yojananyosef.github.io.
 */
const CACHE_PREFIX = 'aletheia-codex-v2';
const PAGES_CACHE = CACHE_PREFIX + '-pages';
const ASSETS_CACHE = CACHE_PREFIX + '-assets';
const BASE = new URL(self.registration.scope).pathname.replace(/\/$/, '');

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(PAGES_CACHE)
            .then((cache) => cache.addAll([BASE + '/', BASE + '/404.html']))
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
                        .filter(
                            (key) =>
                                key !== PAGES_CACHE &&
                                key !== ASSETS_CACHE &&
                                key.startsWith('aletheia-codex-'),
                        )
                        .map((key) => caches.delete(key)),
                ),
            )
            .then(() => self.clients.claim()),
    );
});

async function networkFirst(request, cacheName, fallbackPath) {
    const cache = await caches.open(cacheName);
    try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
    } catch {
        const hit = await cache.match(request);
        if (hit) return hit;
        if (fallbackPath) {
            const fallback = await cache.match(BASE + fallbackPath);
            if (fallback) return fallback;
        }
        throw new Error('sin conexión y sin copia en caché');
    }
}

async function staleWhileRevalidate(request, cacheName) {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(request);
    const network = fetch(request).then((response) => {
        if (response.ok) cache.put(request, response.clone());
        return response;
    });
    return hit ?? network;
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    if (request.mode === 'navigate') {
        event.respondWith(networkFirst(request, PAGES_CACHE, '/'));
        return;
    }
    event.respondWith(staleWhileRevalidate(request, ASSETS_CACHE));
});
