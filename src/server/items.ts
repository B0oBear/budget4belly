// Items the owner adds to the shared list (lib/items.ts). Their prices are in base_prices, like every shared price.
import { createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import type { Items } from "../lib/food";
import { checkItem } from "../lib/items";
import { today } from "../lib/plan";
import { owner } from "./basePrices";
import { orm } from "./db.server";
import { basePrices, items, prices } from "./schema";

export const getItems = createServerFn({ method: "GET" }).handler(async (): Promise<Items> =>
  Object.fromEntries((await orm.select().from(items).orderBy(items.name)).map((i) => [i.id, { ...i, price: 0 }])));

/** Adds an item with its price, or changes it when `id` is set. */
export const saveItem = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown) => {
    const x = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
    if (typeof x.price !== "number" || !Number.isSafeInteger(x.price) || x.price < 1 || x.price > 10_000) throw new Error("Check the price");
    if (x.checked !== true) throw new Error("Check the allergens against the label first");
    return { id: typeof x.id === "string" ? x.id : null, item: x.item as object, price: x.price };
  })
  .handler(async ({ data }) => {
    const all = await getItems();
    const old = data.id === null ? null : all[data.id];
    if (old === undefined) throw new Error("That item has been removed");
    const item = checkItem(data.item, Object.values(all).filter((i) => i !== old));
    const id = old?.id ?? `item-${crypto.randomUUID().slice(0, 8)}`;
    const price = { price: data.price, source: "manual" as const, shop: null, pricedOn: today() };
    // people's own prices are for the old pack
    const resized = old && (old.pack !== item.pack || old.unit !== item.unit);
    await orm.batch([
      orm.insert(items).values({ id, ...item }).onConflictDoUpdate({ target: items.id, set: item }),
      orm.insert(basePrices).values({ item: id, ...price }).onConflictDoUpdate({ target: basePrices.item, set: price }),
      ...(resized ? [orm.delete(prices).where(eq(prices.item, id))] : []),
    ]);
  });

/** Recipes that use it keep the ingredient, as one we know nothing about. */
export const deleteItem = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown) => {
    const id = (d as { id?: unknown } | null)?.id;
    if (typeof id !== "string") throw new Error("Unknown item");
    return { id };
  })
  .handler(async ({ data }) => {
    if (!(await getItems())[data.id]) return;
    await orm.batch([
      orm.delete(items).where(eq(items.id, data.id)),
      orm.delete(basePrices).where(eq(basePrices.item, data.id)),
      orm.delete(prices).where(eq(prices.item, data.id)),
    ]);
  });
