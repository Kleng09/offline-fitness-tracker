const CACHE = "lift-log-v4";
const APP_FILES = ["./", "./index.html", "./styles.css?v=3", "./app.js?v=3", "./manifest.json", "./icon.svg"];
const LIBRARIES = [
  "https://cdn.jsdelivr.net/npm/dexie@4/dist/dexie.min.js",
  "https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"
];
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(APP_FILES);
    await Promise.all(LIBRARIES.map(async url => {
      try { const response = await fetch(url, { mode: "cors" }); if (response.ok) await cache.put(url, response); }
      catch (error) { console.warn("Could not cache optional library", url, error); }
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("lift-log-") && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try { const response = await fetch(request); if (response.ok) (await caches.open(CACHE)).put(request, response.clone()); return response; }
      catch { return caches.match("./index.html"); }
    })());
  } else if (LIBRARIES.includes(request.url)) {
    event.respondWith((async () => {
      const cached = await caches.match(request.url);
      if (cached) return cached;
      try { const response = await fetch(request); if (response.ok) (await caches.open(CACHE)).put(request.url, response.clone()); return response; }
      catch { return new Response("", { status: 503, statusText: "Library unavailable offline" }); }
    })());
  }
});

