import { createServerFn } from "@tanstack/react-start";
import { changing } from "./limits";
import { putBack } from "./undo.server";
import { UserError } from "../lib/userError";

/** Puts back something the user just removed, from the token its delete function returned. False when it's too late, or it's already back. */
export const undoRemove = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const token = (d as { token?: unknown } | null)?.token;
    if (typeof token !== "string" || token.length > 60) throw new UserError("There's nothing to undo");
    return { token };
  })
  .handler(({ data, context }) => putBack(context.user.id, data.token));
