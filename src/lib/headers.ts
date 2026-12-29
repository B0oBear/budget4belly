// Security headers for everything the server answers (src/server.ts). Nothing it sends may be stored: every page has the signed-in user in it.

/** `app` is Cresslet's. Its `url` says whether the site is on https: a request's own address says http on the live app, which is behind a proxy. */
export function secured(response: Response, app: { url: string; deployId: string }): Response {
  // `npm run dev` and Cresslet Studio, whose preview shows the app in a frame. A deployed app's is an id
  const framed = app.deployId === "dev";
  // a copy, because a redirect's headers can't be changed
  const res = new Response(response.body, response);
  // scripts aren't limited: that needs a nonce on the inline ones in __root.tsx and TanStack's own
  res.headers.set("Content-Security-Policy", ["base-uri 'self'", "object-src 'none'", ...(framed ? [] : ["frame-ancestors 'none'"])].join("; "));
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "same-origin");
  res.headers.set("Cache-Control", "private, no-store");
  // only for this address: the domain is shared with other apps, so no includeSubDomains or preload
  if (app.url.startsWith("https:")) res.headers.set("Strict-Transport-Security", "max-age=31536000");
  return res;
}
