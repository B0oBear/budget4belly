// The signed-in person's own data as a file, linked from their Profile page. GET /api/my-data
// Like everything the server answers, it's sent as `no-store` (src/server.ts).
import { createFileRoute } from "@tanstack/react-router";
import { currentUser, ownerId } from "../../server/auth.server";
import { orm } from "../../server/db.server";
import { readPersonal } from "../../server/personal";

export const Route = createFileRoute("/api/my-data")({
  server: {
    handlers: {
      GET: async () => {
        const user = await currentUser();
        const data = user && (await readPersonal(orm, user.id, await ownerId()));
        if (!data) return new Response(null, { status: 302, headers: { location: "/login?redirect=%2Fprofile" } });
        return new Response(JSON.stringify(data, null, 2), {
          headers: { "content-type": "application/json; charset=utf-8", "content-disposition": 'attachment; filename="budget-for-your-belly.json"' },
        });
      },
    },
  },
});
