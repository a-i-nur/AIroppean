// Docker substitutes a content hash so a new release gets its own complete cache.
const prefix = "airoppean-shell-";
const cacheName = prefix + "BUILD_HASH";
const shell = [
  "/", "/site.css", "/site.js", "/messages.js", "/icons.js", "/workspace.js", "/local-workspace.js", "/runner.js",
  "/impressum.html", "/datenschutz.html", "/legal.css",
  "/catalog.js", "/workspace-agents.md", "/favicon.svg", "/install.js",
  "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/maskable.png",
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(shell.map(path => new Request(path, { cache: "reload" })))
  ));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const path = url.pathname === "/index.html" ? "/" : url.pathname;
  if (!shell.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(path) || fetch(request);
  })());
});
