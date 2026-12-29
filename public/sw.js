// The installed app's service worker. All it does is show a page saying you're offline, instead of the browser's error, when a page can't load.
// It never stores anything: pages hold people's own budgets and prices, and an old copy would be wrong.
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

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } })));
});
