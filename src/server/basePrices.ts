// The shared price list: what a pack costs for everyone who hasn't typed their own price. Only the owner changes it, on
// /prices, and nothing changes until they approve it. Prices come from the ONS (Open Government Licence: credit it where
// they're shown, components/PriceCredit.tsx) or by hand. Trolley.co.uk and AllSupers ban copying theirs, however rarely.
import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import { averages, parseCsv, type BasePrice } from "../lib/averages";
import { INGREDIENTS, isCustom, isIngredient } from "../lib/food";
import { isDate, today } from "../lib/plan";
import { authed } from "./auth";
import { orm } from "./db.server";
import { basePrices } from "./schema";

export const owner = createMiddleware({ type: "function" }).middleware([authed]).server(async ({ next, context }) => {
  if (!context.user.owner) throw new Error("Only the app's owner can change these prices");
  return next();
});

/** Public: the home page shows costs too. */
export const getBasePrices = createServerFn({ method: "GET" }).handler(async (): Promise<Record<string, BasePrice>> =>
  Object.fromEntries((await orm.select().from(basePrices)).map(({ item, ...p }) => [item, p])));

// the files behind the ONS's shopping prices comparison tool, updated every month
const ONS = "https://raw.githubusercontent.com/onsdigital/cpi-items-actions/main";

/** The latest UK averages, for the owner to look over. Saves nothing. */
export const fetchAverages = createServerFn({ method: "POST" }).middleware([owner]).handler(async () => {
  const read = async (file: string) => {
    const res = await fetch(`${ONS}/${file}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!res?.ok) throw new Error("Couldn't reach the ONS. Try again later.");
    return parseCsv(await res.text());
  };
  const [sizes, months] = await Promise.all([read("metadata.csv"), read("avgprice.csv")]);
  const oldest = new Date(Date.now() - 150 * 86_400_000).toISOString().slice(0, 10);
  const result = averages(sizes, months, oldest);
  if (!result.found.length) throw new Error("The ONS has changed its files, so we can't read its prices any more.");
  return result;
});

type Change = { item: string; price: number; source: BasePrice["source"]; pricedOn: string };
/** Saves approved averages, or prices typed in (dated today). */
export const saveBasePrices = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown): Change[] => {
    if (!Array.isArray(d) || !d.length || d.length > 200) throw new Error("Choose at least one price");
    return d.map((x: Record<string, unknown> | null) => {
      const { item, price, source, pricedOn } = x ?? {};
      if (typeof item !== "string" || !isIngredient(item) || isCustom(item)) throw new Error("Unknown item");
      if (typeof price !== "number" || !Number.isSafeInteger(price) || price < 1 || price > 10_000) throw new Error("Check the price");
      if (source === "manual") return { item, price, source, pricedOn: today() };
      if (source !== "ons" || !isDate(pricedOn)) throw new Error("Check the date");
      return { item, price, source, pricedOn };
    });
  })
  .handler(async ({ data }) => {
    const [first, ...rest] = data.map(({ item, ...set }) =>
      orm.insert(basePrices).values({ item, ...set }).onConflictDoUpdate({ target: basePrices.item, set }));
    await orm.batch([first, ...rest]);
  });

/** Goes back to the estimate in lib/food.ts. */
export const clearBasePrice = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown) => {
    const item = (d as { item?: unknown } | null)?.item;
    // an added item has no estimate to go back to
    if (typeof item !== "string" || !Object.hasOwn(INGREDIENTS, item)) throw new Error("Type a price");
    return { item };
  })
  .handler(async ({ data }) => {
    await orm.delete(basePrices).where(eq(basePrices.item, data.item));
  });
