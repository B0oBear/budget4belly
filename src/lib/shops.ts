// Works out how much is in a supermarket's product, and what that makes one of our packs cost. No server imports.
import type { Ingredient, Item } from "./food";

/** A product as a shop's website shows it. Prices are in pence. */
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

/** A product as the Supermarket Prices API sends it (server/supermarketPrices.server.ts). Its prices are in pounds. */
type ApiProduct = {
  id: string; store: string; name: string; url: string | null; price: number; was_price: number | null; member_price: number | null;
  unit_price: string | null; offer: string | null; observed_at: string;
};
const pence = (pounds: number | null) => (pounds === null ? null : Math.round(pounds * 100));
/** The parts we keep, in pence. Null when it has no usable price or date. */
export function fromApi(p: ApiProduct): ShopProduct | null {
  const price = Math.round(p.price * 100), seen = p.observed_at.slice(0, 10);
  if (!(price > 0) || !/^\d{4}-\d\d-\d\d$/.test(seen)) return null;
  return {
    id: p.id, store: p.store, name: p.name.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(), url: p.url?.startsWith("https://") ? p.url : null, price, was: pence(p.was_price), member: pence(p.member_price),
    // Ocado's offers end in text meant for screen readers
    unitPrice: p.unit_price, offer: p.offer?.replace(/Offer name:.*$/s, "").trim() || null, seen,
  };
}

const SHOPS: Record<string, string> = { "asda.com": "Asda", "lidl.co.uk": "Lidl", "ocado.com": "Ocado", "tesco.com": "Tesco" };
export const shopName = (store: string) => (Object.hasOwn(SHOPS, store) ? SHOPS[store] : store);

/** An amount of a product: `unit` is g, ml or what the ingredient is counted in. */
export type Size = { qty: number; unit: string };

// What the label says one of our packs is, when that isn't `pack`: tins are sold by their full weight and ours are
// drained, and some things we count are also sold by weight.
const LABEL_GRAMS: Record<string, number> = {
  chickpeas: 400, kidney: 400, blackbeans: 400, whitebeans: 400, greenlentils: 400, tuna: 145,
  blackeyebeans: 400, tinnedcorn: 198, tinnedpeas: 290, tinnedpotato: 540, tinnedcarrot: 300, grapefruit: 900, chickenstock: 100, beefstock: 100, banana: 750, apple: 900, pear: 600, orange: 750, satsuma: 560, kiwi: 420, plum: 360, lemon: 400, lime: 260,
  bread: 800, wraps: 490, gfbread: 420, gfveganbread: 420, corntortillas: 320, rye: 500, pitta: 360, gfpitta: 240, bagelthins: 270, bagels: 450, naan: 260,
  wheatbiscuits: 450, oatcakes: 240, ricecakes: 120, stock: 100,
};
/** What one is, in our unit, for food we weigh that shops also sell by the piece: a pepper, a bunch, a bulb of garlic. */
const SINGLE: Record<string, number> = {
  garlic: 10, onion: 150, carrot: 80, potato: 180, sweetpotato: 200, freshpeppers: 150, courgette: 200, avocado: 140, leek: 170, cucumber: 330, cabbage: 800,
  cauliflower: 700, freshbroccoli: 350, aubergine: 280, celery: 360, squash: 1000, mango: 250, swede: 600, lettuce: 400, melon: 700, springonion: 100, fennel: 250, parsnip: 120,
};
/** Sold one at a time, so a name with no size or number means one, unless it's plural. */
const WHOLE = new Set(["cucumber", "cabbage", "cauliflower", "aubergine", "celery", "squash", "lettuce", "swede", "melon", "mango", "avocado", "freshpeppers"]);
const PLURAL = /\b(peppers|avocados|mango(e)?s|melons|cucumbers|aubergines|lettuces)\b/i;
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

/** The parts of a product its size is read from. */
export type Sized = Pick<ShopProduct, "name" | "price" | "was" | "unitPrice">;
const PER = /(£?)(\d+(?:\.\d+)?)(p?)\s*(?:\/|per )\s*(kg|kilo|litre|lt|100g|100ml|each|item)(?!\w)(?!\s*dr)/i;
/** The size worked out from the unit price: 62p at "£12.40/kg" is 50g. */
function fromUnitPrice(p: Sized): (Size & { each: boolean }) | null {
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

// a loaf's number isn't its slices
const UNCOUNTABLE = new Set(["cloves", "slices"]);
/** How much is in a product, in a unit we can compare with ours. `rough` when it's from the unit price. Null when it doesn't say. */
export function productSize(p: Sized, ing: Ingredient | Item): (Size & { rough: boolean }) | null {
  const units = ourSizes(ing).map((s) => s.unit);
  const unitPrice = fromUnitPrice(p);
  if (ing.unit !== "g" && ing.unit !== "ml" && !UNCOUNTABLE.has(ing.unit)) {
    const n = counted(p.name);
    if (n) return { qty: n, unit: ing.unit, rough: false };
    if (unitPrice?.each) return { qty: unitPrice.qty, unit: ing.unit, rough: true };
  }
  const size = weighed(p.name);
  if (size) return units.includes(size.unit) ? { ...size, rough: false } : null;
  const one = SINGLE[ing.id];
  if (one && unitPrice?.each) return { qty: (counted(p.name) ?? unitPrice.qty) * one, unit: ing.unit, rough: true };
  if (one && !unitPrice && WHOLE.has(ing.id) && !PLURAL.test(p.name)) return { qty: one, unit: ing.unit, rough: true };
  return unitPrice && !unitPrice.each && units.includes(unitPrice.unit) ? { qty: unitPrice.qty, unit: unitPrice.unit, rough: true } : null;
}

/** A product counted as one of our items, for lists to choose from. `pack` is how much of the item it has, and `each` what our pack costs at its price. */
export type Choice = {
  id: number; store: string; name: string; url: string | null; price: number; was: number | null; member: number | null; offer: string | null; seen: string;
  pack: number | null; rough: boolean; each: number | null; item: string | null; fixed: boolean;
};
/** Few people buy 10kg of rice for a week's dinners, so its price per kilo would make every plan look too cheap. */
const BULK = 4;
/** The product with the most for the money, leaving out packs over 4 times ours when there's anything smaller. */
export function bestValue<P extends { price: number; pack: number }>(all: P[], ing: { pack: number }): P {
  const usual = all.filter((p) => p.pack <= ing.pack * BULK);
  return (usual.length ? usual : all).reduce((a, b) => (b.price / b.pack < a.price / a.pack ? b : a));
}
/** What our pack costs when `pack` of the item costs `price`. */
export const priceFor = (price: number, pack: number, ing: { pack: number }) => Math.max(1, Math.round((price * ing.pack) / pack));

/** How much of our item is in a product, in the item's own unit: a 400g tin of chickpeas has 240g. */
export const inOurUnit = (size: Size, ing: Ingredient | Item): number | null => {
  const ours = ourSizes(ing).find((s) => s.unit === size.unit);
  return ours && size.qty > 0 ? Math.round((size.qty / ours.qty) * ing.pack * 100) / 100 : null;
};
