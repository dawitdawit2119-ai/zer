// Zer service worker: keeps the app and the NASA data on the phone so it opens
// and works in the field with no network. Bump VERSION to force a refresh.
const VERSION = "zer-v1";
const PRECACHE = [
  "/",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/data/south-wollo.json",
  "/data/north-shewa.json",
  "/data/bale.json",
  "/data/east-gojjam.json",
  "/data/south-tigray.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page sends the script/style URLs it already loaded, so the very first
// visit is enough to work offline afterwards.
self.addEventListener("message", (event) => {
  if (event.data?.type === "cache-urls" && Array.isArray(event.data.urls)) {
    const same = event.data.urls.filter((u) => new URL(u).origin === self.location.origin);
    event.waitUntil(caches.open(VERSION).then((c) => c.addAll(same).catch(() => {})));
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // AI chat POSTs always go to the network
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // Pages: try the network for the newest version, fall back to the saved copy.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put("/", copy)); return res; })
        .catch(() => caches.match("/")),
    );
    return;
  }
  // Built assets and data never change under the same URL: saved copy first.
  event.respondWith(
    caches.match(req).then((hit) => hit ?? fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});
