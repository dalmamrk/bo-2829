// Ad ogni modifica di file precache incrementare CACHE (vN)
const CACHE = "bonov26-v13";
const TILE_CACHE = "bonov26-tiles-v2";
const MAX_TILES = 400;

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./styles.css",
  "./config.js",
  "./data.js",
  "./photos.js",
  "./pois.js",
  "./weather.js",
  "./app.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./img/luoghi/bregoli-640.jpg",
  "./img/luoghi/meloncello-640.jpg",
  "./img/luoghi/parco-talon-640.jpg",
  "./img/luoghi/piazza-maggiore-640.jpg",
  "./img/luoghi/porta-san-mamolo-640.jpg",
  "./img/luoghi/porta-saragozza-640.jpg",
  "./img/luoghi/portico-colle-640.jpg",
  "./img/luoghi/portico-fuga-640.jpg",
  "./img/luoghi/portico-orfanelle-640.jpg",
  "./img/luoghi/portico-salita-640.jpg",
  "./img/luoghi/ronzano-640.jpg",
  "./img/luoghi/san-luca-640.jpg",
  "./img/luoghi/san-pellegrino-640.jpg",
  "./img/luoghi/trecento-scalini-640.jpg",
  "./img/luoghi/via-del-genio-640.jpg",
  "./img/luoghi/villa-ghigi-640.jpg",
  "./img/luoghi/villa-spada-640.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith("bonov26-") && k !== CACHE && k !== TILE_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

function isTileRequest(url) {
  return (
    url.hostname === "tile.openstreetmap.org" ||
    url.hostname.endsWith(".tile.openstreetmap.org") ||
    url.hostname.endsWith(".tile.opentopomap.org")
  );
}

function isCdnAsset(url) {
  return (
    url.hostname === "unpkg.com" ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com"
  );
}

async function trimTileCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_TILES) return;
  const excess = keys.length - MAX_TILES;
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Open-Meteo: lascia passare (cache gestita da weather.js)
  if (url.hostname === "api.open-meteo.com") return;

  // Tile mappa: cache-first in cache separata (max 400 tile FIFO, solo risposte CORS valide)
  if (isTileRequest(url)) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const resp = await fetch(req);
        if (resp && resp.ok && resp.type !== "opaque") {
          try {
            await cache.put(req, resp.clone());
            await trimTileCache(cache);
          } catch {
            // Ignora errori di quota senza bloccare la tile
          }
        }
        return resp;
      })
    );
    return;
  }

  // Leaflet CDN e Google Fonts: cache-first nella cache principale
  if (isCdnAsset(url)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const resp = await fetch(req);
        if (resp && resp.ok && resp.type !== "opaque") {
          try {
            await cache.put(req, resp.clone());
          } catch {
            // Ignora errori di quota
          }
        }
        return resp;
      })
    );
    return;
  }

  // Solo richieste stessa origine da qui in poi
  if (url.origin !== self.location.origin) return;

  // Navigazioni e HTML: network-first con fallback alla cache
  if (req.mode === "navigate" || req.destination === "document" || url.pathname.endsWith(".html") || url.pathname.endsWith("/")) {
    event.respondWith(
      fetch(req)
        .then(async (resp) => {
          if (resp && resp.ok) {
            try {
              const cache = await caches.open(CACHE);
              await cache.put(req, resp.clone());
            } catch {
              // Ignora errori di quota
            }
          }
          return resp;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return (await cache.match(req)) || (await cache.match("./index.html")) || (await cache.match("./"));
        })
    );
    return;
  }

  // Asset locali (css, js, jpg, png, webmanifest): stale-while-revalidate
  if (/\.(css|js|jpg|jpeg|png|webmanifest)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then(async (resp) => {
            if (resp && resp.ok) {
              try {
                await cache.put(req, resp.clone());
              } catch {
                // Ignora errori di quota
              }
            }
            return resp;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});
