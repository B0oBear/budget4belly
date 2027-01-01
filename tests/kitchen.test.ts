import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { Recipe } from "../src/lib/food.ts";
import type { Kept, KitchenEvent } from "../src/lib/kitchen.ts";

registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { RECIPES, shoppingList } = await import("../src/lib/food.ts");
const { canMake, checkKept, hint, householdCost, kitchenStock, lastTopUp, learned, missingFrom, reminder, rowFor, showDays, stepOf, takeFor, toTopUp, useSoon, wasteOf } = await import("../src/lib/kitchen.ts");
const { INGREDIENTS } = await import("../src/lib/food.ts");
const { pickMeals, usable, weekDays } = await import("../src/lib/plan.ts");

const kept = (x: Partial<Kept>): Kept => ({ id: 1, name: "Rice", item: "rice", place: "Cupboard", qty: 500, low: null, lasts: null, since: "2026-12-28", counted: "2026-12-30", useBy: null, price: null, hints: true, ...x });
const recipe = (id: string, uses: Recipe["uses"]): Recipe => ({ id, name: id, slot: "dinner", uses, steps: [] });
const menu = new Map([recipe("a", { rice: 100 }), recipe("b", { rice: 100, peas: 50 }), recipe("c", { pasta: 100, peas: 50 })].map((x) => [x.id, x]));
const pricing = { currency: "GBP" as const, prices: {}, base: {}, items: {} };
const week = "2026-12-28", today = "2026-12-30", next = "2027-01-04";

test("reminds when it's down to the amount they said, or has lasted as long as they said", () => {
  assert.equal(reminder(kept({ qty: 0 }), today), null);
  assert.equal(reminder(kept({ qty: 2, low: 2 }), today), "low");
  assert.equal(reminder(kept({ qty: 3, low: 2 }), today), null);
  assert.equal(reminder(kept({ qty: 0, low: 0 }), today), "low");
  assert.equal(reminder(kept({ lasts: 2 }), "2026-12-29"), null);
  assert.equal(reminder(kept({ lasts: 2 }), today), "check");
  const roll = kept({ name: "Toilet roll", item: null, qty: 1, low: 2 });
  assert.deepEqual(toTopUp([roll], today, [{ title: "toilet roll ", done: false }]), []);
  assert.deepEqual(toTopUp([roll], today, [{ title: "Toilet roll", done: true }]), [roll]);
});

test("one press is a quarter of a pack, or one of something counted", () => {
  assert.equal(stepOf(INGREDIENTS.rice), 250);
  assert.equal(stepOf(INGREDIENTS.eggs), 1);
  assert.equal(stepOf(null), 1);
});

test("the kitchen counts for the whole of a week that's started, and for next week after this week's meals", () => {
  const meals = [{ date: week, slot: "dinner" as const, recipeId: "a" }, { date: today, slot: "dinner" as const, recipeId: "a" }, { date: next, slot: "dinner" as const, recipeId: "a" }];
  const of = (o: object) => kitchenStock({ kitchen: [kept({}), kept({ qty: 20, place: "Other" }), kept({ name: "Bin bags", item: null })], items: {}, menu, portions: 2, week, today, meals, bought: new Set(), ...o });
  // 200g went on Monday, before they said they have 520g
  const { keeps: stock, lots } = of({});
  assert.deepEqual([stock, lots], [{ rice: 720 }, []]);
  const [rice] = shoppingList(menu, ["a", "a"], 2, pricing, stock);
  assert.equal(rice.packs, 0);
  // today's 200g comes off for next week, and Monday's doesn't
  assert.deepEqual(of({ week: next }).keeps, { rice: 320 });
  assert.deepEqual(of({ bought: new Set(["rice"]) }).keeps, {});
  // used up, but what it was still covers Monday
  assert.deepEqual(of({ kitchen: [kept({ qty: 0 })] }).keeps, { rice: 200 });
  assert.deepEqual(of({ kitchen: [kept({ item: "item-00000000" })] }).keeps, {});
  // today's is cooked, so it's off the amount already: it counts towards this week, and doesn't come off next week's
  const cooked = meals.map((m) => ({ ...m, cooked: m.date === today }));
  assert.deepEqual(of({ meals: cooked }).keeps, { rice: 920 });
  assert.deepEqual(of({ meals: cooked, week: next }).keeps, { rice: 520 });
  // Monday's was after they counted and nobody said it was cooked, so its food is still in the amount
  const early = [kept({ counted: week })];
  assert.deepEqual(of({ kitchen: early }).keeps, { rice: 500 });
  assert.deepEqual(of({ kitchen: early, week: next }).keeps, { rice: 100 });
});

test("food with a use-by date only counts for meals in time, and not at all once it's past", () => {
  const dinner = (date: string, cooked = false) => ({ date, slot: "dinner" as const, recipeId: "a", cooked });
  const of = (useBy: string, w = week) => kitchenStock({ kitchen: [kept({ useBy }), kept({ id: 2, qty: 100 })], items: {}, menu, portions: 2, week: w, today, meals: [], bought: new Set() });
  assert.deepEqual(of("2026-12-31"), { keeps: { rice: 100 }, lots: [{ item: "rice", qty: 500, by: "2026-12-31" }] });
  assert.deepEqual(of("2026-12-29"), { keeps: { rice: 100 }, lots: [] });
  assert.deepEqual(of("2027-01-03", next).lots, []);
  const lots = [{ item: "rice", qty: 300, by: "2026-12-31" }, { item: "rice", qty: 300, by: "2027-01-02" }];
  const use = (...dates: ReturnType<typeof dinner>[]) => usable(lots, dates, menu, 2, today);
  assert.deepEqual(use(dinner("2026-12-31")), [200, 0]);
  assert.deepEqual(use(dinner(today), dinner("2026-12-31"), dinner("2027-01-01")), [300, 300]);
  assert.deepEqual(use(dinner("2027-01-03"), dinner("2026-12-29"), dinner(today, true)), [0, 0]);
});

test("meals they can make come first, and ones that need a lot of shopping don't come at all", () => {
  const names = (list: Kept[]) => canMake(menu, list, 2, pricing, today).map((m) => [m.recipe.id, m.missing]);
  assert.deepEqual(names([kept({})]), [["a", []], ["b", ["peas"]]]);
  assert.deepEqual(names([kept({ qty: 199 })]), []);
  assert.deepEqual(names([kept({}), kept({ item: "peas", qty: 100 })]), [["b", []], ["a", []], ["c", ["pasta"]]]);
  // what's going off comes before what isn't, and what's gone off doesn't count
  assert.equal(names([kept({ qty: 200 }), kept({ item: "peas", qty: 100, useBy: today }), kept({ item: "pasta", qty: 200 })])[0][0], "c");
  assert.deepEqual(names([kept({ useBy: "2026-12-29" })]), []);
  assert.deepEqual(missingFrom(menu.get("b")!, { rice: 200 }, 2, {}), ["peas"]);
});

test("cooking takes what's going off first, and never more than there is", () => {
  const list = [kept({ id: 1, qty: 150 }), kept({ id: 2, qty: 100, useBy: today }), kept({ id: 3, item: "peas", qty: 500 })];
  assert.deepEqual(takeFor(list, menu.get("b")!, 2, {}), [{ id: 2, item: "rice", qty: 100 }, { id: 1, item: "rice", qty: 100 }, { id: 3, item: "peas", qty: 100 }]);
  assert.deepEqual(takeFor(list, menu.get("a")!, 5, {}).map((t) => t.qty), [100, 150]);
  assert.deepEqual(takeFor([], menu.get("a")!, 2, {}), []);
});

test("new shopping doesn't go in with what has a use-by date", () => {
  const dated = kept({ id: 1, useBy: today }), plain = kept({ id: 2 });
  const rice = { item: "rice", name: "Rice" };
  assert.equal(rowFor([dated, plain], rice).into, plain);
  assert.deepEqual(rowFor([dated], rice), { into: null, moved: dated });
  assert.equal(rowFor([{ ...dated, qty: 0 }], rice).into?.id, 1);
  assert.deepEqual(rowFor([dated], { item: null, name: "Rice" }), { into: null, moved: null });
  assert.equal(rowFor([kept({ id: 5, item: null, name: "Bin bags" })], { item: null, name: "bin bags" }).into?.id, 5);
});

test("works out how long things last, and what that costs", () => {
  const log = (dates: string[], x: Partial<KitchenEvent> = {}) => dates.map((date, id): KitchenEvent => ({ id, date, kind: "topped", name: "Toilet roll", item: null, qty: 9, worth: null, ...x }));
  const roll = kept({ name: "Toilet roll", item: null, qty: 4, price: 450 });
  const three = log(["2026-11-01", "2026-11-15", "2026-11-15", "2026-11-29"]);
  assert.equal(learned(roll, log(["2026-11-01", "2026-11-15"])), null);
  assert.equal(learned(roll, three), 14);
  assert.equal(learned(roll, log(["2026-11-01", "2026-11-15"]).concat(log(["2026-11-29"], { kind: "wasted" }))), null);
  assert.equal(learned(kept({}), log(["2026-11-01", "2026-11-11", "2026-12-01"], { name: "Any name", item: "rice" })), 15);
  assert.equal(hint(roll, three), 14);
  assert.equal(hint({ ...roll, lasts: 13 }, three), null);
  assert.equal(hint({ ...roll, lasts: 28 }, three), 14);
  assert.equal(hint({ ...roll, low: 2 }, three), null);
  assert.equal(hint({ ...roll, hints: false }, three), null);
  assert.equal(lastTopUp(roll, three), 9);
  assert.deepEqual([7, 21, 10].map(showDays), ["1 week", "3 weeks", "10 days"]);
  const cost = householdCost([roll, kept({ id: 2, name: "Bin bags", item: null }), kept({})], three);
  // 4.50 every 14 days
  assert.deepEqual([cost.total, cost.unknown.map((k) => k.name)], [978, ["Bin bags"]]);
});

test("what's near its date, and what was thrown away", () => {
  const list = [kept({ id: 1, useBy: "2027-01-02" }), kept({ id: 2, useBy: "2026-12-20" }), kept({ id: 3, useBy: "2027-01-03" }), kept({ id: 4, useBy: today, qty: 0 }), kept({ id: 5 })];
  assert.deepEqual(useSoon(list, today).map((k) => k.id), [2, 1]);
  const e = (id: number, date: string, worth: number | null, kind: KitchenEvent["kind"] = "wasted"): KitchenEvent => ({ id, date, kind, name: "Rice", item: "rice", qty: 1, worth });
  const w = wasteOf([e(1, "2026-12-01", 100), e(2, "2026-11-30", 50), e(3, "2026-08-01", 25), e(4, "2026-12-02", null), e(5, "2026-12-02", 999, "topped")], today);
  assert.deepEqual([w.month, w.quarter, w.rows.map((x) => x.id)], [100, 150, [4, 1, 2, 3]]);
});

test("a plan leaves days before today alone, and uses more of what's at home", () => {
  const all = new Map(RECIPES.map((x) => [x.id, x]));
  const stock = { chickpeas: 960, rice: 1000, spinach: 900, tomatoes: 1600 };
  const plan = (s: Record<string, number>) => pickMeals({ week, keep: [], menu: all, portions: 2, budget: { min: 0, max: 0 }, pricing, have: new Set(), stock: s, from: today });
  const used = (meals: ReturnType<typeof plan>) => shoppingList(all, meals.map((m) => m.recipeId), 2, pricing, {}).filter((i) => i.ing.id in stock)
    .reduce((n, i) => n + Math.min(i.need, stock[i.ing.id as keyof typeof stock]) / i.ing.pack, 0);
  const runs = Array.from({ length: 4 }, () => [plan(stock), plan({})]);
  assert.deepEqual([...new Set(runs[0][0].map((m) => m.date))], weekDays(week).filter((x) => x >= today));
  const total = (i: number) => runs.reduce((n, r) => n + used(r[i]), 0);
  assert.ok(total(0) > total(1), `${total(0)} against ${total(1)}`);
});

test("a plan uses food before its use-by date", () => {
  const all = new Map(RECIPES.map((x) => [x.id, x]));
  const lots = [{ item: "mince", qty: 500, by: "2027-01-01" }];
  const plan = (l: typeof lots) => pickMeals({ week, keep: [], menu: all, portions: 2, budget: { min: 0, max: 0 }, pricing, have: new Set(), stock: {}, lots: l, from: today });
  const used = (l: typeof lots) => Array.from({ length: 4 }, () => usable(lots, plan(l), all, 2, today)[0]).reduce((n, q) => n + q, 0);
  const [dated, without] = [used(lots), used([])];
  assert.ok(dated > without && dated >= 1000, `${dated} against ${without}`);
});

test("what's typed is checked", () => {
  const ok = { name: " Milk ", item: "milk", place: "Fridge", qty: 0, low: 500, lasts: null, useBy: null, price: null };
  assert.equal(checkKept(ok).name, "Milk");
  for (const bad of [{ name: "" }, { name: "x".repeat(61) }, { place: "Shed" }, { qty: -1 }, { qty: NaN }, { qty: "1" }, { low: Infinity }, { low: undefined }, { lasts: 0 }, { lasts: 1.5 }, { useBy: "soon" }, { useBy: "2027-02-30" }, { price: -1 }, { price: 1.5 }]) {
    assert.throws(() => checkKept({ ...ok, ...bad }), undefined, JSON.stringify(bad));
  }
});
