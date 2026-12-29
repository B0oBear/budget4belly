// The app's service worker. With no internet it opens the offline shopping list (src/routes/offline.tsx) instead of the browser's error.
// It keeps only that page, as a signed-out visitor sees it, and the app's own code. Never pages or data with people's own budgets in: the list itself is
// in localStorage (src/lib/offlineStore.ts).
const CACHE = "offline-v1";
const PAGE = "/offline";
const LOGO = "/header-chase.webp";
/** With the page saved, how long to wait on a bad signal before showing it. */
const WAIT_MS = 10_000;

/** For when the page hasn't been saved yet. */
const OFFLINE = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>You're offline | Budget for Your Belly</title>
<style>
  :root { color-scheme: light dark; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  body { margin: 0; min-height: 100vh; min-height: 100dvh; box-sizing: border-box; padding: 24px; display: grid; place-content: center; justify-items: center; gap: 16px; text-align: center; background: light-dark(#fdebd0, #1f0b0d); color: light-dark(#451214, #fdebd0); }
  h1, p { margin: 0; max-width: 32ch; }
  button { font: inherit; font-weight: 600; min-height: 44px; padding: 8px 18px; border-radius: 999px; border: 2.5px solid light-dark(#501618, #fdac9e); background: #fc7e74; color: #3d0f11; }
</style>
<h1>You're offline</h1>
<p>Your plan and budget need the internet. Check your connection and try again.</p>
<button type="button" onclick="location.reload()">Try again</button>
<script>addEventListener("online", () => location.reload())</script>
</html>`;

/** The built files that some code or a page mentions. Their names change with what's in them, so a saved one is never out of date. */
const assetsIn = (text) => [...new Set([...text.matchAll(/(?:assets\/|\.\/)([\w.~-]+\.(?:js|css|woff2))\b/g)].map((m) => `/assets/${m[1]}`))].sort();

/** Saves the offline page and everything it could load. The page goes in last, so it's never there without them. */
async function save() {
  const page = await fetch(PAGE, { credentials: "omit", cache: "no-store" });
  if (!page.ok || page.redirected) return;
  const cache = await caches.open(CACHE);
  const wanted = assetsIn(await page.clone().text());
  const old = await cache.match(PAGE);
  if (old && String(assetsIn(await old.text())) === String(wanted)) return;
  const seen = new Set();
  let next = wanted;
  while (next.length) {
    for (const url of next) seen.add(url);
    const found = await Promise.all(next.map(async (url) => {
      let res = await cache.match(url);
      if (!res) {
        res = await fetch(url);
        // some names it finds aren't files
        if (res.status === 404 || (res.headers.get("content-type") ?? "").includes("text/html")) return [];
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        await cache.put(url, res.clone());
      }
      return url.endsWith(".woff2") ? [] : assetsIn(await res.text());
    }));
    next = [...new Set(found.flat())].filter((url) => !seen.has(url));
  }
  await cache.add(LOGO);
  await cache.put(PAGE, page);
  for (const req of await cache.keys()) {
    const { pathname } = new URL(req.url);
    if (pathname !== PAGE && pathname !== LOGO && !seen.has(pathname)) await cache.delete(req);
  }
}

async function open(request) {
  const saved = await caches.match(PAGE);
  try {
    if (!saved) return await fetch(request);
    return await Promise.race([fetch(request), new Promise((_, no) => setTimeout(() => no(new Error("too slow")), WAIT_MS))]);
  } catch {
    if (!saved) return new Response(OFFLINE, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
    // the app starts from the address, so the page has to be at its own
    return new URL(request.url).pathname === PAGE ? saved : Response.redirect(PAGE);
  }
}
const savedFirst = async (request) => (await caches.match(request.url, { ignoreVary: true })) ?? fetch(request);

let saving = Promise.resolve();
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  if (e.data !== "save-offline") return;
  // it tries again the next time the app opens
  saving = saving.then(save).catch(() => {});
  e.waitUntil(saving);
});
self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET") return;
  const { origin, pathname } = new URL(request.url);
  if (request.mode === "navigate") e.respondWith(open(request));
  else if (origin === self.location.origin && pathname.startsWith("/assets/")) e.respondWith(savedFirst(request));
  else if (origin === self.location.origin && pathname === LOGO) e.respondWith(fetch(request).catch(() => savedFirst(request)));
});
