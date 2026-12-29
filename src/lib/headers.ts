// Security headers for everything the server answers (src/server.ts). Nothing it sends may be stored: every page has the signed-in user in it.

/** `framed`: may be shown in a frame, for the Studio's preview only. */
export function secured(response: Response, { https, framed }: { https: boolean; framed: boolean }): Response {
  // a copy, because a redirect's headers can't be changed
  const res = new Response(response.body, response);
  // scripts aren't limited: that needs a nonce on the inline ones in __root.tsx and TanStack's own
  res.headers.set("Content-Security-Policy", ["base-uri 'self'", "object-src 'none'", ...(framed ? [] : ["frame-ancestors 'none'"])].join("; "));
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "same-origin");
  res.headers.set("Cache-Control", "private, no-store");
  // only for this address: the domain is shared with other apps, so no includeSubDomains or preload
  if (https) res.headers.set("Strict-Transport-Security", "max-age=31536000");
  return res;
}
