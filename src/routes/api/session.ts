// Who's signed in, for the offline page (askWho in lib/offlineStore.ts). GET /api/session
// Null must only ever mean nobody is: it clears the saved shopping list. Anything going wrong has to be an error instead.
import { createFileRoute } from "@tanstack/react-router";
import { currentUser } from "../../server/auth.server";

export const Route = createFileRoute("/api/session")({
  server: {
    handlers: {
      GET: async () => Response.json({ userId: (await currentUser())?.id ?? null }),
    },
  },
});
