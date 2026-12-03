#!/usr/bin/env node
/**
 * Añade la capa PWA al export estático de Aletheia Codex:
 * manifest, service worker propio, registro e iconos.
 *
 * También corrige las URLs canónicas que el SSR genera con el dominio de
 * producción para que apunten al espejo de GitHub Pages.
 *
 * Uso: node scripts/static-pwa.mjs [dist-static]
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const outDir = resolve(process.argv[2] ?? "dist-static");
const BASE = "/aletheia-codex";
const SITE = `https://yojananyosef.github.io${BASE}`;

const manifest = {
  id: "./",
  name: "Aletheia Codex — lectura morfológica de la Biblia",
  short_name: "Aletheia Codex",
  description:
    "Texto hebreo, griego y latín con transliteración, lexemas, glosas y análisis morfológico.",
  lang: "es",
  dir: "ltr",
  start_url: "./",
  scope: "./",
  display: "standalone",
  background_color: "#00042F",
  theme_color: "#8a3c24",
  categories: ["books", "education", "reference"],
  icons: [
    {
      src: `${BASE}/icons/icon-192.png`,
      sizes: "192x192",
      type: "image/png",
      purpose: "any",
    },
    {
      src: `${BASE}/icons/icon-512.png`,
      sizes: "512x512",
      type: "image/png",
      purpose: "any",
    },
    {
      src: `${BASE}/icons/icon-maskable-512.png`,
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ],
};

const sw = `/* Aletheia Codex — service worker (vanilla, sin dependencias).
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
const BASE = new URL(self.registration.scope).pathname.replace(/\\/$/, '');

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
`;

const registration = `/* Registro del service worker de Aletheia Codex. */
if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
        navigator.serviceWorker.register('${BASE}/sw.js').catch(function (error) {
            console.error('service worker:', error);
        });
    });
}
`;

async function* walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

function addHead(html) {
  if (html.includes('rel="manifest"')) return html;
  const tags =
    `<link rel="manifest" href="${BASE}/manifest.webmanifest">` +
    `<meta name="theme-color" content="#8a3c24">` +
    `<link rel="apple-touch-icon" href="${BASE}/icons/icon-192.png">`;
  return html.replace("</head>", `${tags}</head>`);
}

function addScript(html) {
  if (html.includes(`${BASE}/pwa.js`)) return html;
  return html.replace(
    "</body>",
    `<script src="${BASE}/pwa.js" defer></script></body>`,
  );
}

function canonical(html) {
  return html
    .replaceAll("https://codex.johan.cl", SITE)
    .replace(
      /(<link rel="canonical" href="https:\/\/yojananyosef\.github\.io\/aletheia-codex[^"?#]*?)(?<!\/)(")/g,
      "$1/$2",
    )
    .replace(
      /(<meta property="og:url" content="https:\/\/yojananyosef\.github\.io\/aletheia-codex[^"?#]*?)(?<!\/)(")/g,
      "$1/$2",
    );
}

await writeFile(
  join(outDir, "manifest.webmanifest"),
  JSON.stringify(manifest, null, 2),
);
await writeFile(join(outDir, "sw.js"), sw);
await writeFile(join(outDir, "pwa.js"), registration);

let pages = 0;
for await (const file of walk(outDir)) {
  if (!file.endsWith(".html")) continue;
  const before = await readFile(file, "utf8");
  const after = addScript(addHead(canonical(before)));
  if (after !== before) await writeFile(file, after);
  pages += 1;
}
console.log(`PWA añadida a ${pages} páginas de ${outDir}`);
