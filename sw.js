// Offline support: the app's files are cached, so the form opens without signal.
// Bump VERSION whenever a file changes, so phones fetch the new version.
const VERSION = "plates-v11";
const FILES = ["./", "index.html", "app.css", "app.js", "layout.js", "designs.json", "metrics.json", "prices.json",
               "manifest.webmanifest", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  // "reload": fresh copies from GitHub, not the browser's possibly older ones
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// network first (so updates arrive when online), the cache when offline. "no-cache" asks GitHub whether the
// file changed instead of using the browser's copy, which GitHub lets it keep for 10 minutes
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const net = e.request.mode === "navigate" ? fetch(e.request) : fetch(e.request.url, { cache: "no-cache" });
  e.respondWith(net
    .then(r => {
      const copy = r.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
      return r;
    })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
