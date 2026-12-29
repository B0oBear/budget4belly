import { createMiddleware } from "@tanstack/react-start";
import { authed } from "./auth";
import { limitChanges } from "./limits.server";

/** For server functions that change what a signed-in person has: `authed`, and a limit on how many changes an account can make. */
export const changing = createMiddleware({ type: "function" }).middleware([authed]).server(async ({ next, context }) => {
  await limitChanges(context.user.id);
  return next();
});
