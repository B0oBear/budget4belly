// Start instance: request middleware for every request.
// - CSRF: state-changing requests (server functions are POSTs) must come from this site (Sec-Fetch-Site / Origin), so
//   another site can't make a signed-in browser call them.
// - Errors: only a UserError's message may reach a browser (lib/hideErrors.ts). The rest are logged without their messages.
// - Schema: the database is brought up to date on the first request (in the studio, the preview's first page load),
//   so its tables are there from the start, not only once some query needs them. Queries can rely on it.
import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { hide, hiddenErrors } from "./lib/hideErrors";
import { migrate } from "./server/db.server";

/** Called by a script with a key, never by a browser with a cookie (routes/api/products.ts). */
const LOAD_PATH = "/api/products";

const schema = createMiddleware().server(async ({ next }) => {
  await migrate();
  return next();
});

/** Around every server function, its validator and its middleware, whether a browser called it or a page being drawn here did. */
const hideFunctionErrors = createMiddleware({ type: "function" }).server(async ({ next, serverFnMeta }) => {
  try {
    return await next();
  } catch (e) {
    throw hide(e, serverFnMeta?.name ?? "A server function");
  }
});
/** Around everything else: server routes, the migrations, and requests that never get as far as a server function. */
const hideRequestErrors = createMiddleware().server(async ({ next, request }) => {
  try {
    return await next();
  } catch (e) {
    // they've gone, so nothing will be sent
    if (request.signal.aborted && e === request.signal.reason) throw e;
    // not the query string, which has what was sent to a server function in it
    throw hide(e, `${request.method} ${new URL(request.url).pathname}`);
  }
});

export const startInstance = createStart(() => ({
  serializationAdapters: [hiddenErrors],
  functionMiddleware: [hideFunctionErrors],
  requestMiddleware: [
    hideRequestErrors,
    createCsrfMiddleware({ filter: ({ request }) => request.method !== "GET" && request.method !== "HEAD" && new URL(request.url).pathname !== LOAD_PATH }),
    schema,
  ],
}));
