// Turns a product from a supermarket's website into a price for one of our packs. The owner looks products up and picks
// them on /prices. No server imports.
import type { Ingredient, Item } from "./food";

/** One product found (server/basePrices.ts `findInShops`). Prices are in pence. */
export type ShopProduct = {
  id: string;
  store: string;
  name: string;
  url: string | null;
  price: number;
  was: number | null;
  member: number | null;
  unitPrice: string | null;
  offer: string | null;
  /** YYYY-MM-DD, when this price was seen */
  seen: string;
};

const SHOPS: Record<string, string> = { "asda.com": "Asda", "lidl.co.uk": "Lidl", "ocado.com": "Ocado", "tesco.com": "Tesco" };
export const shopName = (store: string) => (Object.hasOwn(SHOPS, store) ? SHOPS[store] : store);

/** An amount of a product: `unit` is g, ml or what the ingredient is counted in. */
export type Size = { qty: number; unit: string };

// What the label says one of our packs is, when that isn't `pack`: tins are sold by their full weight and ours are
// drained, and some things we count are also sold by weight. The same sizes the ONS prices use (lib/averages.ts).
const LABEL_GRAMS: Record<string, number> = {
  chickpeas: 400, kidney: 400, blackbeans: 400, whitebeans: 400, greenlentils: 400, tuna: 145,
  banana: 750, apple: 900, bread: 800, wraps: 490,
};
/** One of our packs in each unit a shop might sell it in, the likeliest first. */
export function ourSizes(ing: Ingredient | Item): Size[] {
  const each = "each" in ing ? ing.each : null;
  const grams = LABEL_GRAMS[ing.id] ?? (each ? each * ing.pack : null);
  if (ing.unit === "g") return [{ qty: grams ?? ing.pack, unit: "g" }];
  const ours = { qty: ing.pack, unit: ing.unit };
  return grams ? [ours, { qty: grams, unit: "g" }] : [ours];
}

const UNITS: Record<string, [n: number, unit: "g" | "ml"]> = {
  kg: [1000, "g"], g: [1, "g"], litre: [1000, "ml"], litres: [1000, "ml"], ltr: [1000, "ml"], lt: [1000, "ml"], l: [1000, "ml"],
  cl: [10, "ml"], ml: [1, "ml"], pint: [568, "ml"], pints: [568, "ml"],
};
const SIZE = /(?:(\d+)\s*x\s*)?(\d+(?:\.\d+)?)\s*(kg|g|litres?|ltr|lt|l|cl|ml|pints?)\b/gi;
/** The weight or volume in a product's name: "4 x 400g" is 1600g. A multipack wins over the size of one. */
function weighed(name: string): Size | null {
  const all = [...name.matchAll(SIZE)];
  const m = all.find((x) => x[1]) ?? all[0];
  if (!m) return null;
  const [n, unit] = UNITS[m[3].toLowerCase()];
  const qty = Number(m[1] ?? 1) * Number(m[2]) * n;
  return qty > 0 ? { qty: Math.round(qty * 10) / 10, unit } : null;
}
/** How many the name says there are: "6 Pack", "12 Large Eggs", "8 x 11g". Not weights, percentages or ages. */
function counted(name: string): number | null {
  const m = /\b(\d{1,3})[\s-]*(?:pack|pk)\b/i.exec(name) ?? /\b(\d{1,3})\s*x\s*\d/i.exec(name)
    ?? /(?<![\d.])\b(\d{1,3})\b(?!\.\d|\s*(?:[%+]|kg\b|g\b|litres?\b|ltr\b|lt\b|l\b|cl\b|ml\b|pints?\b|months?\b))/i.exec(name);
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

const PER = /(£?)(\d+(?:\.\d+)?)(p?)\s*(?:\/|per )\s*(kg|kilo|litre|lt|100g|100ml|each|item)(?!\w)(?!\s*dr)/i;
/** The size worked out from the unit price: 62p at "£12.40/kg" is 50g. */
function fromUnitPrice(p: ShopProduct): (Size & { each: boolean }) | null {
  const m = PER.exec(p.unitPrice ?? "");
  if (!m || (!m[1] && !m[3])) return null;
  const per = Number(m[2]) * (m[3] ? 1 : 100);
  // Ocado's "Ordinarily" is for the usual price, not the offer
  const price = /ordinarily/i.test(p.unitPrice!) ? p.was ?? p.price : p.price;
  const of = m[4].toLowerCase();
  const qty = (price / per) * (of === "each" || of === "item" ? 1 : of.startsWith("100") ? 100 : 1000);
  if (!Number.isFinite(qty) || qty < 0.9) return null;
  return { qty: Math.round(qty), unit: of === "litre" || of === "lt" || of === "100ml" ? "ml" : "g", each: of === "each" || of === "item" };
}

// a shop's "4 garlic" is 4 bulbs, and a loaf's number isn't its slices
const UNCOUNTABLE = new Set(["cloves", "slices"]);
/** How much is in a product, in a unit we can compare with ours. `rough` when it's from the unit price. Null when it doesn't say. */
export function productSize(p: ShopProduct, ing: Ingredient | Item): (Size & { rough: boolean }) | null {
  const units = ourSizes(ing).map((s) => s.unit);
  const unitPrice = fromUnitPrice(p);
  if (ing.unit !== "g" && ing.unit !== "ml" && !UNCOUNTABLE.has(ing.unit)) {
    const n = counted(p.name);
    if (n) return { qty: n, unit: ing.unit, rough: false };
    if (unitPrice?.each) return { qty: unitPrice.qty, unit: ing.unit, rough: true };
  }
  const size = weighed(p.name);
  if (size) return units.includes(size.unit) ? { ...size, rough: false } : null;
  return unitPrice && !unitPrice.each && units.includes(unitPrice.unit) ? { qty: unitPrice.qty, unit: unitPrice.unit, rough: true } : null;
}

/** What one of our packs costs at that product's price, in pence. Null if that can't be worked out. */
export function packPriceFrom(price: number, size: Size, ing: Ingredient | Item): number | null {
  const ours = ourSizes(ing).find((s) => s.unit === size.unit);
  if (!ours || !(size.qty > 0)) return null;
  const pence = Math.round((price * ours.qty) / size.qty);
  return pence >= 1 && pence <= 10_000 ? pence : null;
}

export type Match = { product: ShopProduct; size: ReturnType<typeof productSize>; price: number | null };
/** Cheapest first for one of our packs, then the ones with no size we can use. */
export function matches(products: ShopProduct[], ing: Ingredient | Item): Match[] {
  return products.map((product) => {
    const size = productSize(product, ing);
    return { product, size, price: size && packPriceFrom(product.price, size, ing) };
  }).sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity) || a.product.price - b.product.price);
}

/** Words to start looking with: "Tinned chickpeas (drained)" → "chickpeas". Shops rarely put the rest in a name. */
export const shopWords = (name: string) =>
  name.replace(/\(.*?\)/g, " ").replace(/^(tinned|frozen|dried|plain|boneless)\s+/i, "").replace(/[-\s]+/g, " ").trim().toLowerCase();
/** What to try when those find nothing: "wholemeal wraps" → "wrap" */
export const lastWord = (words: string) => words.split(" ").at(-1)!.replace(/(ss|oes|ies|s)$/, (end) => (end === "oes" ? "o" : end === "ies" ? "" : end === "ss" ? "ss" : ""));
