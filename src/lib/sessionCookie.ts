// The session cookie's name and settings (src/server/auth.server.ts). The live app shares its domain with other people's apps, and any of them can set a
// cookie called "sid" for the whole domain. Browsers only take a "__Host-" one from this exact site, over https, so there it's the only one read.

export const DEV_COOKIE = "sid";

/** `app` is Cresslet's. Its `url` says whether the site is on https, as in lib/headers.ts: a request's own address (`requestUrl`) says http on the live app. */
export function sessionCookie(app: { url: string; deployId: string }, requestUrl: URL) {
  // `npm run dev` and Cresslet Studio's preview keep the plain name, and so does an app on http, where browsers refuse a "__Host-" cookie
  const live = app.deployId !== "dev" && app.url.startsWith("https:");
  return {
    name: live ? "__Host-sid" : DEV_COOKIE,
    // "__Host-" needs `secure`, this path and no domain, when it's deleted too
    options: { httpOnly: true, sameSite: "lax", secure: live || requestUrl.protocol === "https:", path: "/" },
  } as const;
}
