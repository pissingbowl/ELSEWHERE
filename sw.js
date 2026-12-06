// Network first, so a new version always wins; the cache only covers offline.
const CACHE = "elsewhere-v17";
const SHELL = ["./", "index.html", "styles.css", "brand.css", "app.js", "celebrate.js", "postcard-share.js", "looks.js", "api.js", "vendor/supabase.js", "data.js", "local.js", "config.js", "sandbox.js", "manifest.webmanifest", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "privacy.html", "terms.html", "cookies.html", "legal.css", "topo.svg"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
    .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html"))));
});
