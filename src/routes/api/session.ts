// Who's signed in, for the offline page (askWho in lib/offlineStore.ts). GET /api/session
// Null must only ever mean nobody is: it clears the saved shopping list. Anything going wrong has to be an error instead.
// `?ids=` asks which of those accounts have been deleted (`gone`), which clears what's waiting to be sent to them (dropGone).
// It has to work signed out, so anyone can ask whether an account number is in use. It never says whose, and new numbers can't be guessed.
import { createFileRoute } from "@tanstack/react-router";
import { inArray } from "drizzle-orm";
import { currentUser } from "../../server/auth.server";
import { orm } from "../../server/db.server";
import { users } from "../../server/schema";

export const Route = createFileRoute("/api/session")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // whose unsent changes are on the device. SQLite takes 100 values at most on the live app
        const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter((x) => /^\d{1,16}$/.test(x)).slice(0, 90).map(Number);
        const there = ids.length ? (await orm.select({ id: users.id }).from(users).where(inArray(users.id, ids))).map((x) => x.id) : [];
        return Response.json({ userId: (await currentUser())?.id ?? null, gone: ids.filter((id) => !there.includes(id)) });
      },
    },
  },
});
