// Always tries the internet first, so updates show at once; the saved copy is used only when offline.
const CACHE = "edutorial-v1";
const FILES = ["./", "index.html", "manifest.webmanifest", "css/styles.css", "css/receipt.css",
  "js/logo.js", "js/core.js", "js/store.js", "js/receipt.js", "js/share.js", "js/studio.js", "js/dashboard.js", "js/spending.js", "js/excel.js", "js/app.js",
  "vendor/html2canvas.min.js", "vendor/jspdf.umd.min.js", "vendor/exceljs.min.js",
  "assets/logo.svg", "assets/icon-180.png", "assets/icon-192.png", "assets/icon-512.png",
  "assets/fonts/inter-latin.woff2", "assets/fonts/inter-latin-ext.woff2", "assets/fonts/playfair-latin.woff2", "assets/fonts/playfair-latin-italic.woff2", "assets/fonts/great-vibes-latin.woff2"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: "no-cache" }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request.url, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
