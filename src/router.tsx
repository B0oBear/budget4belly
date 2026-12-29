import { type AnyRoute, createRouter } from "@tanstack/react-router";
import { hide } from "./lib/hideErrors";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const router = createRouter({
    routeTree,
    context: { user: null },
    scrollRestoration: true,
    defaultPreload: "intent",
  });
  // what this throws takes the error's place, whatever a loader threw, before the server draws the page and writes the error into it
  if (typeof document === "undefined") {
    for (const route of Object.values(router.routesById) as AnyRoute[]) route.options.onError = (e: unknown) => { throw hide(e, `Page ${route.id}`); };
  }
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
