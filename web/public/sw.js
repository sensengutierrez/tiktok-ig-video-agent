// Service worker: makes the app open fast and installable.
// - /assets/* files have a hash in their name, so they never change: serve them from cache first.
// - Pages: try the network (so new deploys show up), fall back to cache after 3s or when offline.
// - API calls and media always go to the network.
const CACHE = "agent-editor-v8";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/manifest.webmanifest", "/icon.svg"])));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
const put = (req, res) => {
  if (res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
};
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api") || url.pathname.startsWith("/media")) return;
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => put(e.request, r))));
    return;
  }
  e.respondWith(
    new Promise((resolve) => {
      let done = false;
      const fallback = () => caches.match(e.request).then((r) => r || caches.match("/"));
      const timer = setTimeout(() => fallback().then((r) => { if (r && !done) { done = true; resolve(r); } }), 3000);
      fetch(e.request)
        .then((r) => { clearTimeout(timer); if (!done) { done = true; resolve(put(e.request, r)); } })
        .catch(() => { clearTimeout(timer); fallback().then((r) => { if (!done) { done = true; resolve(r || Response.error()); } }); });
    }),
  );
});
