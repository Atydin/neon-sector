const CACHE_PREFIX = "neon-sector-";
const CACHE_NAME = CACHE_PREFIX + "v6";
const SHELL = [
  "./", "./index.html", "./style.css", "./game.js", "./manifest.webmanifest",
  "./vendor/idb-keyval.js",
  "./assets/barlow.woff2", "./assets/space-mono.woff2",
  "./assets/icon-192.png", "./assets/icon-512.png", "./assets/icon-maskable.png"
];
const shellURLs = new Set(SHELL.map(path => new URL(path, self.registration.scope).href));
const startURL = self.registration.scope;
const indexURL = new URL("./index.html", startURL).href;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(
    SHELL.map(path => new Request(path, { cache: "reload" }))
  )));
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
  if (request.mode === "navigate" && (request.url.split("?")[0] === startURL || request.url.split("?")[0] === indexURL)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      return await cache.match(indexURL) || fetch(request);
    })());
  } else if (shellURLs.has(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      return await cache.match(request) || fetch(request);
    })());
  }
});
