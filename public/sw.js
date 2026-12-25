// Maydon service worker: ilovani o'rnatish va internet uzilganda oflayn sahifani ko'rsatish uchun.
// Kodni o'zgartirsangiz, VERSION'ni ham o'zgartiring (eski kesh tozalanadi).
const VERSION = "v3";
const STATIC_CACHE = "maydon-static-" + VERSION;
const PAGES_CACHE = "maydon-pages-" + VERSION;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !k.endsWith(VERSION)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Admin panel va API hech qachon keshlanmaydi
  if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/api/")) return;
  // Shaxsiy sahifalar ham qurilmada saqlanmaydi
  if (url.pathname.startsWith("/profil") || url.pathname.startsWith("/kirish")) return;

  // Sahifalar: avval internetdan, bo'lmasa keshdan, u ham bo'lmasa oflayn sahifa
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(PAGES_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(req)) || (await caches.match(OFFLINE_URL)))
    );
    return;
  }

  // Statik fayllar: avval keshdan
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(req, copy));
            }
            return res;
          })
      )
    );
  }
});
