const CACHE_PREFIX = "neon-sector-";
const CACHE_NAME = CACHE_PREFIX + "v13";
const SHELL = [
  "./", "./index.html", "./style.css", "./game.js", "./duel.js", "./config.js", "./manifest.webmanifest",
  "./vendor/idb-keyval.js",
  "./assets/barlow.woff2", "./assets/space-mono.woff2",
  "./assets/icon-192.png", "./assets/icon-512.png", "./assets/icon-maskable.png"
];
const shellURLs = new Set(SHELL.map(path => new URL(path, self.registration.scope).href));
const startURL = self.registration.scope;
const indexURL = new URL("./index.html", startURL).href;

async function putCache(request, response) {
  if (!response || !response.ok) return response;
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
  return response;
}

async function networkFirst(request, fallbackURL) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const fresh = await fetch(request, { cache: "no-store" });
    await putCache(request, fresh);
    if (fallbackURL && request.mode === "navigate") await putCache(fallbackURL, fresh);
    return fresh;
  } catch {
    return await cache.match(request) || (fallbackURL ? await cache.match(fallbackURL) : null) || Response.error();
  }
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL.map(path => new Request(path, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = request.url.split("?")[0];
  if (request.mode === "navigate" && (url === startURL || url === indexURL || url === startURL + "index.html")) {
    event.respondWith(networkFirst(request, indexURL));
  } else if (shellURLs.has(request.url) || shellURLs.has(url)) {
    event.respondWith(networkFirst(request));
  }
});
