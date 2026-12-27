// Keeps the app's own files on the phone so it opens without a connection.
// Garmin data (/app/api) and sign-in are never cached here.
const CACHE = "app-v2";
const FILES = ["./", "style.css", "app.js", "logic.js", "manifest.webmanifest", "icon-192.png", "fonts/latin.woff2", "fonts/latin-ext.woff2", "fonts/cyrillic.woff2", "fonts/mono-latin.woff2", "fonts/mono-latin-ext.woff2", "fonts/mono-cyrillic.woff2", "bg/zurich.jpg"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())),
);
self.addEventListener("fetch", (e) => {
  const path = new URL(e.request.url).pathname;
  if (e.request.method !== "GET" || /^\/app\/(api\/|login|logout)/.test(path) || !path.startsWith("/app/")) return;
  // Fresh files first, the saved copy when offline.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
        }
        return res;
      })
      .catch(async () => (await caches.match(e.request)) ?? Response.error()),
  );
});
