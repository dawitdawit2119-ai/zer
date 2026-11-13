// Zer service worker: keeps the app and the NASA data on the phone so it opens
// and works in the field with no network. Bump VERSION to force a refresh.
const VERSION = "zer-v2";
const CLIMATE_CACHE = "zer-climate"; // live NASA POWER lookups; kept across app versions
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
  "/data/nebraska.json",
  "/data/punjab.json",
  "/data/western-kenya.json",
  "/data/mato-grosso.json",
  "/data/sahel-niger.json",
  "/data/castilla-leon.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== CLIMATE_CACHE).map((k) => caches.delete(k))))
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
  if (url.origin !== self.location.origin) return;

  // Live climate for any farm on Earth: newest from the network, and a saved
  // copy so a farm looked up once still opens with no connection.
  if (url.pathname === "/api/climate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CLIMATE_CACHE).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.open(CLIMATE_CACHE).then((c) => c.match(req)).then((hit) => hit ?? Response.json(
          { error: "No internet connection, and this farm has not been looked up on this phone before." },
          { status: 503 },
        ))),
    );
    return;
  }
  if (url.pathname.startsWith("/api/")) return; // everything else under /api (Ask Zer) is network-only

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
