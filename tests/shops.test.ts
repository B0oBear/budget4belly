import assert from "node:assert/strict";
import { test } from "node:test";
import { lastWord, matches, packPriceFrom, productSize, shopWords, type ShopProduct } from "../src/lib/shops.ts";

const ing = (id: string, pack: number, unit: string) => ({ id, name: id, pack, unit, price: 100, aisle: "Cupboard", kcal: 0, protein: 0, veg: "" as const });
const product = (name: string, price = 100, unitPrice: string | null = null, was: number | null = null): ShopProduct =>
  ({ id: name, store: "tesco.com", name, url: null, price, was, member: null, unitPrice, offer: null, seen: "2026-12-22" });
const oats = ing("oats", 1000, "g"), milk = ing("milk", 2272, "ml"), eggs = ing("eggs", 12, "eggs");

test("reads weights and volumes from names", () => {
  const size = (name: string, of = oats) => { const s = productSize(product(name), of); return s && [s.qty, s.unit, s.rough]; };
  assert.deepEqual(size("Porridge Oats 1Kg"), [1000, "g", false]);
  assert.deepEqual(size("Tomatoes 4 X 400G"), [1600, "g", false]);
  assert.deepEqual(size("Yogurts 500g (4 x 125g)"), [500, "g", false]);
  assert.deepEqual(size("Semi Skimmed Milk 4 Pints", milk), [2272, "ml", false]);
  assert.deepEqual(size("Long Life Milk 6 x 1 Litre", milk), [6000, "ml", false]);
  assert.equal(size("Oat Drink 1L"), null); // ml, when ours is g
  assert.equal(size("Carrots"), null);
});

test("reads how many there are, not other numbers", () => {
  const count = (name: string, unitPrice: string | null = null, price = 100) => productSize(product(name, price, unitPrice), eggs)?.qty;
  assert.equal(count("12 Free Range Large Eggs"), 12);
  assert.equal(count("15 Eggs 805g"), 15);
  assert.equal(count("Eggs 6 Pack"), 6);
  assert.equal(count("Eggs 5% More, 7+ Months 300g"), undefined);
  assert.equal(count("Medium Eggs", "Ordinarily 24.6p per item", 295), 12);
  // 4 bulbs aren't 4 cloves
  assert.equal(productSize(product("4 Garlic", 87, "(21.8p/each)"), ing("garlic", 10, "cloves")), null);
});

test("falls back to the unit price, unless it's for the drained weight", () => {
  assert.deepEqual(productSize(product("Chillies", 62, "(£12.40/kg)"), oats), { qty: 50, unit: "g", rough: true });
  assert.deepEqual(productSize(product("Milk", 130, "Ordinarily £1.14 per litre", 150), milk), { qty: 1316, unit: "ml", rough: true });
  assert.equal(productSize(product("Tuna", 59, "£5.78/kg DR.WT"), oats), null);
  assert.equal(productSize(product("Tofu", 250, "£8.33/unit"), oats), null);
});

test("works out the price of our pack", () => {
  assert.equal(packPriceFrom(164, { qty: 500, unit: "g" }, oats), 328);
  assert.equal(packPriceFrom(45, { qty: 400, unit: "g" }, ing("chickpeas", 240, "g")), 45); // drained
  assert.equal(packPriceFrom(79, { qty: 800, unit: "g" }, ing("bread", 20, "slices")), 79);
  assert.equal(packPriceFrom(100, { qty: 0, unit: "g" }, oats), null);
  assert.equal(packPriceFrom(100, { qty: NaN, unit: "g" }, oats), null);
  assert.equal(packPriceFrom(90_000, { qty: 1, unit: "g" }, oats), null);
});

test("puts the cheapest for our pack first, and unknown sizes last", () => {
  const found = matches([product("Oats", 10), product("Oats 500g", 90), product("Oats 1kg", 120)], oats);
  assert.deepEqual(found.map((m) => m.price), [120, 180, null]);
});

test("picks words to look for", () => {
  assert.equal(shopWords("Tinned chickpeas (drained)"), "chickpeas");
  assert.equal(shopWords("Semi-skimmed milk"), "semi skimmed milk");
  assert.deepEqual(["wholemeal wraps", "kiwis", "potatoes", "swiss", "berries"].map(lastWord), ["wrap", "kiwi", "potato", "swiss", "berr"]);
});
