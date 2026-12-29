// Items the owner adds to the shared list (lib/items.ts). Each costs what its cheapest product does, unless the owner typed a price.
import { createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import type { Items } from "../lib/food";
import { checkItem } from "../lib/items";
import { today } from "../lib/plan";
import { owner } from "./auth";
import { orm } from "./db.server";
import { cheapestFor, rematch } from "./catalogue.server";
import { basePrices, items, prices } from "./schema";
import { UserError } from "../lib/userError";

export const getItems = createServerFn({ method: "GET" }).handler(async (): Promise<Items> =>
  Object.fromEntries((await orm.select().from(items).orderBy(items.name)).map((i) => [i.id, { ...i, price: 0 }])));

/** Adds an item, or changes it when `id` is set. Without a price it uses the cheapest product with its name. */
export const saveItem = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown) => {
    const x = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
    const price = x.price ?? null;
    if (price !== null && (typeof price !== "number" || !Number.isSafeInteger(price) || price < 1 || price > 10_000)) throw new UserError("Check the price");
    if (x.checked !== true) throw new UserError("Check the allergens against the label first");
    return { id: typeof x.id === "string" ? x.id : null, item: x.item as object, price };
  })
  .handler(async ({ data }) => {
    const all = await getItems();
    const old = data.id === null ? null : all[data.id];
    if (old === undefined) throw new UserError("That item has been removed");
    const item = checkItem(data.item, Object.values(all).filter((i) => i !== old));
    const id = old?.id ?? `item-${crypto.randomUUID().slice(0, 8)}`;
    if (data.price === null && (await cheapestFor({ ...item, id, price: 0 }, all)) === null) throw new UserError("No supermarket product has that name and a size we can read, so type a price");
    const price = data.price === null ? null : { price: data.price, pricedOn: today() };
    // people's own prices are for the old pack
    const resized = old && (old.pack !== item.pack || old.unit !== item.unit);
    await orm.batch([
      orm.insert(items).values({ id, ...item }).onConflictDoUpdate({ target: items.id, set: item }),
      price ? orm.insert(basePrices).values({ item: id, ...price }).onConflictDoUpdate({ target: basePrices.item, set: price }) : orm.delete(basePrices).where(eq(basePrices.item, id)),
      ...(resized ? [orm.delete(prices).where(eq(prices.item, id))] : []),
    ]);
    await rematch(await getItems(), id);
  });

/** Recipes that use it keep the ingredient, as one we know nothing about. */
export const deleteItem = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown) => {
    const id = (d as { id?: unknown } | null)?.id;
    if (typeof id !== "string") throw new UserError("Unknown item");
    return { id };
  })
  .handler(async ({ data }) => {
    if (!(await getItems())[data.id]) return;
    await orm.batch([
      orm.delete(items).where(eq(items.id, data.id)),
      orm.delete(basePrices).where(eq(basePrices.item, data.id)),
      orm.delete(prices).where(eq(prices.item, data.id)),
    ]);
    await rematch(await getItems(), data.id);
  });
