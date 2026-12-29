// The `products` table: our own copy of the Supermarket Prices API, with each product counted as one generic item (lib/matching.ts).
// Plans and lists read prices from here, so they never wait for the API, and the app works while it can't be reached.
import { db } from "cresslet";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { BasePrice } from "../lib/basePrice";
import { INGREDIENTS, productId, type Ingredient, type Item, type Items } from "../lib/food";
import { matchItem } from "../lib/matching";
import { bestValue, inOurUnit, priceFor, productSize, type Choice, type ShopProduct, type Sized } from "../lib/shops";
import { orm } from "./db.server";
import { products } from "./schema";
import { UserError } from "../lib/userError";

type Food = Ingredient | Item;
const food = (id: string, items: Items): Food | undefined => INGREDIENTS[id] ?? items[id];

/** What a product counts as, and how much of it there is. */
function match(p: Sized, items: Items) {
  const item = matchItem(p.name, items);
  const ing = item ? food(item, items) : undefined;
  return { item: ing ? item : null, ...(ing ? packOf(p, ing) : { pack: null, rough: false }) };
}
export function packOf(p: Sized, ing: Food) {
  const size = productSize(p, ing);
  const pack = size && inOurUnit(size, ing);
  return { pack: pack && pack > 0 ? pack : null, rough: !!size?.rough };
}

/** SQLite takes 100 parameters a statement here, so rows go in as JSON, a few hundred at a time. */
const chunks = <T>(rows: T[], size = 400) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => JSON.stringify(rows.slice(i * size, (i + 1) * size)));

/** Replaces the catalogue with everything the API has now, all or none. */
export async function saveCatalogue(list: ShopProduct[], items: Items) {
  const rows = [...new Map(list.map((p) => [p.id, { ...p, ...match(p, items) }])).values()];
  const before = (await orm.select({ n: sql<number>`count(*)` }).from(products).where(eq(products.gone, false)).get())?.n ?? 0;
  // half an answer would make most prices disappear
  if (!rows.length || rows.length < before / 2) throw new UserError(`Only ${rows.length} products came back, and there are ${before} now, so nothing was changed. Try again later.`);
  await db.batch([
    { sql: "UPDATE products SET gone = 1", params: [] },
    ...chunks(rows).map((json) => ({
      sql: `INSERT INTO products (sku, store, name, url, price, was, member, unit_price, offer, seen, item, pack, rough)
        SELECT value->>'id', value->>'store', value->>'name', value->>'url', value->>'price', value->>'was', value->>'member', value->>'unitPrice', value->>'offer',
          value->>'seen', value->>'item', value->>'pack', value->>'rough' FROM json_each(?) WHERE true
        ON CONFLICT (sku) DO UPDATE SET store = excluded.store, name = excluded.name, url = excluded.url, price = excluded.price, was = excluded.was, member = excluded.member,
          unit_price = excluded.unit_price, offer = excluded.offer, seen = excluded.seen, gone = 0,
          item = CASE WHEN fixed THEN item ELSE excluded.item END, pack = CASE WHEN fixed THEN pack ELSE excluded.pack END, rough = CASE WHEN fixed THEN rough ELSE excluded.rough END`,
      params: [json],
    })),
  ]);
  return { products: rows.length, matched: rows.filter((r) => r.item).length };
}

/** Works out again what counts as an item the owner added, changed or removed. Products they chose by hand stay, unless the item has gone. */
export async function rematch(items: Items, id: string) {
  const rows = await orm.select({ id: products.id, name: products.name, price: products.price, was: products.was, unitPrice: products.unitPrice, item: products.item, fixed: products.fixed }).from(products);
  const changed = rows.flatMap((p) => {
    if (p.fixed && (p.item !== id || items[id])) return [];
    const now = match(p, items);
    return p.item === id || now.item === id ? [{ id: p.id, ...now }] : [];
  });
  if (!changed.length) return;
  await db.batch(chunks(changed).map((json) => ({
    sql: `UPDATE products SET item = j.value->>'item', pack = j.value->>'pack', rough = j.value->>'rough', fixed = 0 FROM json_each(?) AS j WHERE products.id = j.value->>'id'`,
    params: [json],
  })));
}

/** What a new item's pack would cost, or null when no product has its name and a size. */
export async function cheapestFor(item: Item, others: Items): Promise<number | null> {
  const items = { ...others, [item.id]: item };
  const rows = await orm.select({ name: products.name, price: products.price, was: products.was, unitPrice: products.unitPrice }).from(products).where(eq(products.gone, false));
  const costs = rows.flatMap((p) => {
    const m = match(p, items);
    return m.item === item.id && m.pack ? [priceFor(p.price, m.pack, item)] : [];
  });
  return costs.length ? Math.min(...costs) : null;
}

/** The product each generic item gets its price from. */
export async function cheapest(items: Items) {
  const rows = await orm.select({ item: products.item, price: products.price, pack: products.pack, store: products.store, name: products.name, seen: products.seen })
    .from(products).where(and(isNotNull(products.item), isNotNull(products.pack), eq(products.gone, false)));
  type Row = Omit<(typeof rows)[number], "item" | "pack"> & { item: string; pack: number };
  const byItem = new Map<string, Row[]>();
  for (const p of rows as Row[]) byItem.set(p.item, [...(byItem.get(p.item) ?? []), p]);
  return [...byItem].flatMap(([id, all]) => {
    const ing = food(id, items);
    return ing ? [{ ing, ...bestValue(all, ing) }] : [];
  });
}

/** Every product that counts as an item, best value first and unknown sizes last. */
export async function choices(id: string, items: Items): Promise<Choice[]> {
  const ing = food(id, items);
  if (!ing) return [];
  const rows = await orm.select().from(products).where(and(eq(products.item, id), eq(products.gone, false)));
  return rows.map((p) => toChoice(p, ing)).sort((a, b) => (a.each ?? Infinity) - (b.each ?? Infinity) || a.price - b.price);
}
export const toChoice = ({ id, store, name, url, price, was, member, offer, seen, pack, rough, item, fixed }: typeof products.$inferSelect, ing: Food | undefined): Choice =>
  ({ id, store, name, url, price, was, member, offer, seen, pack, rough, item, fixed, each: pack && ing ? priceFor(price, pack, ing) : null });

/** What only added items have. Built-in ones' diet and allergens are in lib/needs.ts, found through `of`. */
const PLAIN = { each: null, diet: "meat", levels: {}, hasNutrition: true };
/**
 * Exact products people picked for their recipes, as items: the food they count as, in the product's own size and price. Ones that have
 * left the shops keep their last price. Ones we no longer count as a food, or can't size, are left out, and the recipe uses the generic item.
 */
export async function pickedItems(ids: number[], items: Items): Promise<{ items: Items; base: Record<string, BasePrice> }> {
  const picks: Items = {}, base: Record<string, BasePrice> = {};
  if (!ids.length) return { items: picks, base };
  const rows = await orm.select().from(products).where(sql`${products.id} in (select value from json_each(${JSON.stringify([...new Set(ids)])}))`);
  for (const p of rows) {
    const ing = p.item ? food(p.item, items) : undefined;
    if (!ing || !p.pack) continue;
    const id = productId(p.id);
    picks[id] = { ...PLAIN, ...ing, id, of: ing.id, name: p.name, pack: p.pack, price: p.price } as Item;
    base[id] = { price: p.price, source: "shop", shop: p.store, product: p.name, pricedOn: p.seen };
  }
  return { items: picks, base };
}
