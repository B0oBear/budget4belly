// UK average prices from the Office for National Statistics, turned into prices for our packs. No server imports.
import { INGREDIENTS } from "./food";
import { shopName } from "./shops";

/** A price everyone sees: an ONS average, one the owner typed in, or a supermarket's (`shop`). `pricedOn` is YYYY-MM-DD. */
export type BasePrice = { price: number; source: "ons" | "manual" | "shop"; shop: string | null; pricedOn: string };
export type Average = { item: string; price: number; pricedOn: string; onsName: string; onsSize: string };

/**
 * Our ingredient → the ONS product that is the same food, and how much of it one of our packs is, in the ONS's unit (g,
 * ml, "each" or "pack"). Only true matches: the ONS has no frozen spinach, and its chicken is breast, not thighs. The
 * rest keep our estimate until the owner types a price.
 */
const ONS: Record<string, [name: string, pack: number]> = {
  onion: ["Onions", 1000],
  carrot: ["Carrots", 1000],
  potato: ["Potatoes - white", 2000],
  sweetpotato: ["Potatoes - sweet", 1000],
  cabbage: ["Cabbage", 1],
  banana: ["Bananas", 750], // 5 at 150g, skin on
  apple: ["Apples - not cooking", 900], // 6 at 150g
  bread: ["Bread - sliced wholemeal or brown", 800],
  wraps: ["Wraps and tortillas (without filling)", 490], // 8 at about 61g
  milk: ["Milk - cow's (whole, fresh)", 2272], // the ONS's semi-skimmed is a 2 pint price; 4 pints cost less per pint
  cheese: ["Cheese - Cheddar", 350],
  eggs: ["Eggs - free-range", 12],
  peas: ["Peas - frozen", 900],
  berries: ["Fruit - frozen", 500],
  oats: ["Oats or porridge", 1000],
  oatdrink: ["Milk - oat", 1000],
  pasta: ["Pasta - dry", 500],
  noodles: ["Noodles - Asian-style", 250],
  chickpeas: ["Beans - canned or jarred (excl. baked beans)", 400], // 240g drained is a 400g tin
  kidney: ["Beans - canned or jarred (excl. baked beans)", 400],
  beans: ["Baked beans", 400],
  tomatoes: ["Tomatoes - canned or jarred", 400],
  tuna: ["Fish - canned tuna", 145], // 110g drained
  pb: ["Peanut butter", 340],
  herbs: ["Herbs - dried", 18],
};
export const hasAverage = (id: string) => Object.hasOwn(ONS, id);

/** Rows of a CSV file as { heading: value }. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (c !== '"') row[row.length - 1] += c;
      else if (text[i + 1] === '"') row[row.length - 1] += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[row.length - 1] += c;
  }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

/**
 * Our prices from the ONS's two files: `sizes` has each product's pack, `months` its average in each month. `missing` is
 * ingredients whose product is gone, renamed, sold in another unit or has had no price since `oldest`.
 */
export function averages(sizes: Record<string, string>[], months: Record<string, string>[], oldest: string) {
  const found: Average[] = [];
  const missing: string[] = [];
  for (const [item, [onsName, pack]] of Object.entries(ONS)) {
    const onsSize = sizes.find((r) => r.ID_NAME === onsName)?.WEIGHT_SIZE ?? "";
    const size = onsSize === "each" ? ["", "1", "each"] : /^(\d+) (g|ml|pack)$/.exec(onsSize);
    const latest = Object.entries(months.find((r) => r.ID_NAME === onsName) ?? {})
      .filter(([k, v]) => /^\d{4}-\d\d-\d\d$/.test(k) && Number(v) > 0).sort(([a], [b]) => (a < b ? -1 : 1)).at(-1);
    const ours = INGREDIENTS[item].unit;
    const sameUnit = size && (ours === "ml" ? size[2] === "ml" : item === "cabbage" ? size[2] === "each" : item === "eggs" ? size[2] === "pack" : size[2] === "g");
    const price = size && latest ? Math.round((Number(latest[1]) * 100 * pack) / Number(size[1])) : 0;
    if (sameUnit && latest && latest[0] >= oldest && price > 0) found.push({ item, price, pricedOn: latest[0], onsName, onsSize });
    else missing.push(item);
  }
  return { found, missing };
}

const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
export const dayText = (d: string) => day(d, { day: "numeric", month: "short", year: "numeric" });
/** Where a price comes from and how old it is, to show beside it. */
export const priceNote = (p: BasePrice | undefined) =>
  !p ? "estimate"
    : p.source === "ons" ? `UK average, ${day(p.pricedOn, { month: "short", year: "numeric" })}`
      : p.source === "shop" ? `${shopName(p.shop ?? "a supermarket")}, ${dayText(p.pricedOn)}`
        : `checked ${dayText(p.pricedOn)}`;
