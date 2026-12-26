import assert from "node:assert/strict";
import { test } from "node:test";
import { bestValue, fromApi, inOurUnit, priceFor, productSize, type ShopProduct } from "../src/lib/shops.ts";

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
});

test("falls back to the unit price, unless it's for the drained weight", () => {
  assert.deepEqual(productSize(product("Chillies", 62, "(£12.40/kg)"), oats), { qty: 50, unit: "g", rough: true });
  assert.deepEqual(productSize(product("Milk", 130, "Ordinarily £1.14 per litre", 150), milk), { qty: 1316, unit: "ml", rough: true });
  assert.equal(productSize(product("Tuna", 59, "£5.78/kg DR.WT"), oats), null);
  assert.equal(productSize(product("Tofu", 250, "£8.33/unit"), oats), null);
});

test("works out the price of our pack", () => {
  assert.equal(inOurUnit({ qty: 500, unit: "g" }, oats), 500);
  assert.equal(priceFor(164, 500, oats), 328);
  assert.equal(inOurUnit({ qty: 400, unit: "g" }, ing("chickpeas", 240, "g")), 240); // drained
  assert.equal(inOurUnit({ qty: 800, unit: "g" }, ing("bread", 20, "slices")), 20);
  assert.equal(priceFor(1, 5000, ing("x", 100, "g")), 1); // never free
});

test("counts garlic by the bulb", () => {
  const garlic = ing("garlic", 10, "cloves"), size = productSize(product("4 Garlic", 87, "(21.8p/each)"), garlic);
  assert.equal(size && inOurUnit(size, garlic), 40);
});

test("reads the API's products, in pence", () => {
  const p = { id: "asda.com:1", store: "asda.com", name: "Red Onions 1kg", url: "https://asda.com/1", price: 0.65, was_price: null, member_price: 0.29, unit_price: "65.0p/kg", offer: null, observed_at: "2026-12-22T10:00:00Z" };
  assert.deepEqual(fromApi(p), { id: "asda.com:1", store: "asda.com", name: "Red Onions 1kg", url: "https://asda.com/1", price: 65, was: null, member: 29, unitPrice: "65.0p/kg", offer: null, seen: "2026-12-22" });
  assert.equal(fromApi({ ...p, url: "javascript:alert(1)" })?.url, null);
  assert.equal(fromApi({ ...p, price: 0 }), null);
  assert.equal(fromApi({ ...p, observed_at: "" }), null);
});

test("takes the best value, but not from a bulk pack", () => {
  const small = { price: 100, pack: 500 }, usual = { price: 150, pack: 1000 }, bulk = { price: 1000, pack: 10_000 };
  assert.equal(bestValue([small, bulk, usual], oats), usual);
  assert.equal(bestValue([bulk], oats), bulk);
});
