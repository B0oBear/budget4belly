// What a pack of each generic item costs for everyone who hasn't typed their own price: the cheapest supermarket product that counts as it
// (catalogue.server.ts), unless the owner typed one on /prices. Trolley.co.uk and AllSupers ban copying their prices, however rarely.
import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { and, eq, sql } from "drizzle-orm";
import type { BasePrice } from "../lib/basePrice";
import { INGREDIENTS, isIngredient } from "../lib/food";
import { today } from "../lib/plan";
import { fromApi, priceFor, type Choice, type ShopProduct } from "../lib/shops";
import { authed } from "./auth";
import { cheapest, choices, packOf, saveCatalogue, toChoice } from "./catalogue.server";
import { orm } from "./db.server";
import { getItems } from "./items";
import { basePrices, products } from "./schema";
import { supermarketPrices } from "./supermarketPrices.server";

export const owner = createMiddleware({ type: "function" }).middleware([authed]).server(async ({ next, context }) => {
  if (!context.user.owner) throw new Error("Only the app's owner can change these prices");
  return next();
});

/** Public: the home page shows costs too. */
export const getBasePrices = createServerFn({ method: "GET" }).handler(async (): Promise<Record<string, BasePrice>> => {
  const [found, typed] = await Promise.all([getItems().then(cheapest), orm.select().from(basePrices)]);
  const all: Record<string, BasePrice> = {};
  for (const p of found) all[p.item] = { price: priceFor(p.price, p.pack, p.ing), source: "shop", shop: p.store, product: p.name, pricedOn: p.seen };
  for (const { item, price, pricedOn } of typed) all[item] = { price, source: "manual", shop: null, product: null, pricedOn };
  return all;
});

/** How big the catalogue is and when it was last seen, and how many products count as each item. For /prices. */
export const getCatalogue = createServerFn({ method: "GET" }).middleware([owner]).handler(async () => {
  const here = eq(products.gone, false);
  const [all, counts] = await Promise.all([
    orm.select({ total: sql<number>`count(*)`, seen: sql<string | null>`max(${products.seen})` }).from(products).where(here).get(),
    orm.select({ item: products.item, n: sql<number>`count(*)` }).from(products).where(here).groupBy(products.item),
  ]);
  return { total: all?.total ?? 0, seen: all?.seen ?? null, counts: Object.fromEntries(counts.flatMap((c) => (c.item ? [[c.item, c.n]] : []))) };
});

/** Copies every product from the Supermarket Prices API. */
export const loadPrices = createServerFn({ method: "POST" }).middleware([owner]).handler(async () => {
  const list: ShopProduct[] = [];
  try {
    for await (const p of supermarketPrices().allProducts()) {
      const ours = fromApi(p);
      if (ours) list.push(ours);
    }
  } catch (e) {
    // Cresslet turns away requests from one of its apps to another
    if ((e as { status?: unknown }).status === 403) throw new Error("The supermarket prices service won't answer this app. Load the prices from your computer instead: npm run prices:load");
    throw e;
  }
  return saveCatalogue(list, await getItems());
});

const itemId = (d: unknown) => {
  const item = (d as { item?: unknown } | null)?.item;
  if (typeof item !== "string" || !isIngredient(item)) throw new Error("Unknown item");
  return item;
};
/** The products that count as an item, for people to pick an exact one for a recipe. */
export const getChoices = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator((d: unknown) => ({ item: itemId(d) }))
  .handler(async ({ data }): Promise<Choice[]> => choices(data.item, await getItems()));

/** Any products with all these words in their name, whatever they count as now, sized as `item`. */
export const searchProducts = createServerFn({ method: "GET" })
  .middleware([owner])
  .validator((d: unknown) => {
    const q = (d as { q?: unknown } | null)?.q;
    const words = typeof q === "string" && q.length <= 100 ? q.trim().split(/\s+/).filter(Boolean) : [];
    if (!words.length) throw new Error("Type what to look for");
    if (words.length > 10) throw new Error("Use 10 words or fewer");
    return { item: itemId(d), words };
  })
  .handler(async ({ data }): Promise<Choice[]> => {
    const items = await getItems();
    const ing = INGREDIENTS[data.item] ?? items[data.item];
    if (!ing) throw new Error("Unknown item");
    const rows = await orm.select().from(products)
      .where(and(eq(products.gone, false), ...data.words.map((w) => sql`instr(lower(${products.name}), ${w.toLowerCase()}) > 0`))).orderBy(products.price).limit(60);
    return rows.map((p) => toChoice(p.item === data.item ? p : { ...p, ...packOf(p, ing) }, ing));
  });

/** Counts a product as an item, with how much of it there is, or as nothing when `item` is null. Loading prices won't undo it. */
export const setProductItem = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown) => {
    const { id, item, pack } = (d ?? {}) as Record<string, unknown>;
    if (typeof id !== "number" || !Number.isSafeInteger(id)) throw new Error("Unknown product");
    if (item === null) return { id, item: null, pack: null };
    if (typeof pack !== "number" || !(pack > 0 && pack <= 100_000)) throw new Error("Check how much is in it");
    return { id, item: itemId(d), pack };
  })
  .handler(async ({ data: { id, ...set } }) => {
    if (set.item !== null && !INGREDIENTS[set.item] && !(await getItems())[set.item]) throw new Error("Unknown item");
    await orm.update(products).set({ ...set, rough: false, fixed: true }).where(eq(products.id, id));
  });

/** Saves a price the owner typed, which wins over the cheapest product. Null goes back to that, or to the estimate in lib/food.ts. */
export const setBasePrice = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown) => {
    const price = (d as { price?: unknown } | null)?.price ?? null;
    if (price !== null && (typeof price !== "number" || !Number.isSafeInteger(price) || price < 1 || price > 10_000)) throw new Error("Check the price");
    return { item: itemId(d), price };
  })
  .handler(async ({ data: { item, price } }) => {
    if (price !== null) {
      const set = { price, pricedOn: today() };
      await orm.insert(basePrices).values({ item, ...set }).onConflictDoUpdate({ target: basePrices.item, set });
      return;
    }
    // an added item has no estimate to go back to
    if (!Object.hasOwn(INGREDIENTS, item) && !(await cheapest(await getItems())).some((p) => p.item === item)) throw new Error("No supermarket product counts as this, so type a price");
    await orm.delete(basePrices).where(eq(basePrices.item, item));
  });
