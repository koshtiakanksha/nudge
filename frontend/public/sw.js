/**
 * Lets the student pages open with no signal. It stores the pages and the
 * files they load, never anything the user types. The signed-in app needs its
 * server, so it isn't touched.
 */
const CACHE = "nudge-pages-v1";
const PAGES = ["/", "/quick"];
const FILES = "/_next/static/";
const SLOW_MS = 3000; // with a weak signal, stop waiting and open the stored page

/** Every script and style a page mentions. Next writes some without the /_next/ at the front. */
const filesIn = (html) =>
  Array.from(html.matchAll(/static\/(?:chunks|css|media)\/[^"'\\\s<>()?]+/g), (match) => `/_next/${match[0]}`);

/** Stores the current version. Pages go in only after all their files, so a lost signal can't leave half of one. */
async function store() {
  const cache = await caches.open(CACHE);
  const pages = await Promise.all(
    PAGES.map(async (path) => {
      const response = await fetch(path, { cache: "no-cache" });
      if (!response.ok || response.redirected) throw new Error(`Couldn't load ${path}`);
      return { path, response, html: await response.clone().text() };
    })
  );
  const files = new Set(pages.flatMap((page) => filesIn(page.html)));
  await Promise.all(
    Array.from(files, async (file) => {
      if (await cache.match(file)) return; // the name changes whenever the contents do
      const response = await fetch(file);
      if (!response.ok) throw new Error(`Couldn't load ${file}`);
      await cache.put(file, response);
    })
  );
  await Promise.all(pages.map(({ path, response }) => cache.put(path, response)));
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith(FILES) && !files.has(pathname)) await cache.delete(request);
  }
}

/** After a page loads from the network, stores the new version if there is one. */
async function storeIfNew(path, response) {
  if (!response.ok) return;
  const cached = await (await caches.open(CACHE)).match(path);
  if (!cached || (await cached.text()) !== (await response.text())) await store();
}

/** The newest page if it comes quickly, or else the stored one. */
async function openPage(path, online) {
  const cached = await (await caches.open(CACHE)).match(path);
  if (!cached) return online;
  const slow = new Promise((resolve) => setTimeout(() => resolve(cached), SLOW_MS));
  return Promise.race([online.then((response) => (response.ok ? response : cached)).catch(() => cached), slow]);
}

async function openFile(request) {
  const cached = await (await caches.open(CACHE)).match(request, { ignoreSearch: true });
  return cached || fetch(request);
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(store());
});

self.addEventListener("activate", (event) => {
  const old = async () => {
    for (const name of await caches.keys()) if (name.startsWith("nudge-") && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  };
  event.waitUntil(old());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith(FILES)) {
    event.respondWith(openFile(request));
  } else if (request.mode === "navigate" && PAGES.includes(url.pathname)) {
    const online = fetch(request);
    event.waitUntil(online.then((response) => storeIfNew(url.pathname, response.clone())).catch(() => {}));
    event.respondWith(openPage(url.pathname, online));
  }
});
