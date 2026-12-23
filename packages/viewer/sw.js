// Keeps the files of the app in the browser, so that it opens without a connection. The build fills in the two values.
const CACHE = "skein-__VERSION__", FILES = ["__FILES__"].flat();

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith("skein-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const kept = () => caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? (e.request.mode === "navigate" ? caches.match("./") : undefined));
  // Files under assets/ have their content in their name, so a kept one is always right. Anything else is fetched when there is a connection.
  e.respondWith(url.pathname.includes("/assets/") ? kept().then((r) => r ?? fetch(e.request)) : fetch(e.request).catch(() => kept().then((r) => r ?? Response.error())));
});
