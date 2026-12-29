// POST /api/products: replaces the supermarket catalogue. For scripts/load-prices.ts, because the live app can't reach the prices API itself.
// The key is the PRICE_LOAD_KEY secret, used for nothing else. Until it's set, or while it's the same as the prices API's, this refuses everyone.
import { createFileRoute } from "@tanstack/react-router";
import { secrets } from "cresslet";
import { MAX_LOAD, readUpTo } from "../../lib/priceLoad";
import type { ShopProduct } from "../../lib/shops";
import { rateLimit, UserError } from "../../server/auth.server";
import { saveCatalogue } from "../../server/catalogue.server";
import { getItems } from "../../server/items";

const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
/** Takes as long whether the first letter is wrong or the last. */
async function same(a: string, b: string) {
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((diff, n, i) => diff | (n ^ y[i]), 0) === 0;
}
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const orNull = (v: unknown, ok: (v: unknown) => boolean) => v === null || ok(v);
const pence = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
function isProduct(v: unknown): v is ShopProduct {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  return text(p.id, 500) && text(p.name, 500) && text(p.store, 60) && /^[a-z0-9.-]+$/.test(p.store) && pence(p.price) && (p.price as number) > 0 && orNull(p.was, pence) && orNull(p.member, pence)
    && orNull(p.url, (u) => text(u, 1000) && u.startsWith("https://")) && orNull(p.unitPrice, (u) => text(u, 200)) && orNull(p.offer, (u) => text(u, 1000)) && text(p.seen, 10) && /^\d{4}-\d\d-\d\d$/.test(p.seen);
}

export const Route = createFileRoute("/api/products")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // counted before checking, so guesses made at once can't get past it. The right key takes its own back
        let refund: () => Promise<void>;
        try {
          refund = await rateLimit("price-load", 10, 600);
        } catch (e) {
          if (e instanceof UserError) return Response.json({ error: e.message }, { status: 429 });
          throw e;
        }
        const key = secrets.optional("PRICE_LOAD_KEY");
        const given = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
        if (!key || key === secrets.optional("SUPERMARKET_PRICES_API_KEY") || !given || !(await same(key, given))) return Response.json({ error: "Wrong key" }, { status: 401 });
        await refund();
        const sent = await readUpTo(request, MAX_LOAD);
        if (sent === null) return Response.json({ error: `That's over ${MAX_LOAD / 1_000_000} MB, which is too much` }, { status: 413 });
        let body: unknown = null;
        try {
          body = JSON.parse(sent);
        } catch {
          // not JSON: refused below
        }
        if (!Array.isArray(body) || body.length > 50_000) return Response.json({ error: "Send a list of products" }, { status: 400 });
        try {
          return Response.json(await saveCatalogue(body.filter(isProduct), await getItems()));
        } catch (e) {
          if (e instanceof UserError) return Response.json({ error: e.message }, { status: 409 });
          throw e;
        }
      },
    },
  },
});
