import { createServerFn } from "@tanstack/react-start";
import { changing } from "./limits";
import { putBack } from "./undo.server";

/** Puts back something the user just removed, from the token its delete function returned. */
export const undoRemove = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const token = (d as { token?: unknown } | null)?.token;
    if (typeof token !== "string" || token.length > 60) throw new Error("There's nothing to undo");
    return { token };
  })
  .handler(async ({ data, context }) => {
    if (!(await putBack(context.user.id, data.token))) throw new Error("It's too late to undo that. You can add it again yourself");
  });
