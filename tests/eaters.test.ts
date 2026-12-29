import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { Eater } from "../src/lib/eaters.ts";

// lib files import each other without the .ts that Node wants
registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { checkEaters, DAY_KCAL, guideKcal, householdOf, kcalOf } = await import("../src/lib/eaters.ts");
const { nutrition, RECIPES, shoppingList, shopTotal, SLOTS } = await import("../src/lib/food.ts");
const { pickMeals, weekDays } = await import("../src/lib/plan.ts");

const eater = (x: Partial<Eater> = {}): Eater => ({ name: "", kind: "woman", aim: "maintain", kcal: null, ...x });

test("follows the guide unless they typed a goal", () => {
  assert.equal(guideKcal("woman", "maintain"), 2000);
  assert.equal(guideKcal("man", "maintain"), 2500);
  assert.equal(guideKcal("woman", "lose"), 1400);
  assert.equal(guideKcal("man", "gain"), 2900);
  assert.equal(kcalOf(eater({ kcal: 1750 })), 1750);
});
test("accounts that haven't said who they feed count as 2,000 kcal each", () => {
  const h = householdOf({ people: 3, eaters: null });
  assert.deepEqual([h.people, h.kcal], [3, 2000]);
});
test("a mixed household averages its goals", () => assert.equal(householdOf({ people: 2, eaters: [eater(), eater({ kind: "man" })] }).kcal, 2250));
test("turns down goals that are too low, and ignores an aim for a child", () => {
  assert.throws(() => checkEaters([eater({ kcal: 900 })]), /1200/);
  assert.throws(() => checkEaters([]), /between 1 and 12/);
  assert.throws(() => checkEaters([eater({ kind: "robot" as never })]));
  assert.equal(checkEaters([eater({ kind: "other", aim: "lose", kcal: 1000 })])[0].aim, "maintain");
});

const menu = new Map(RECIPES.map((x) => [x.id, x]));
const pricing = { currency: "GBP" as const, prices: {}, base: {}, items: {} };
const plan = (kcal: number, people: number, max: number) => {
  const size = kcal / DAY_KCAL;
  const portions = people * size;
  const started = performance.now();
  const meals = pickMeals({ week: "2026-12-28", keep: [], menu, portions, budget: { min: 0, max }, pricing, have: new Set(), stock: {} });
  const ms = performance.now() - started;
  const days = weekDays("2026-12-28").map((d) => nutrition(meals.filter((m) => m.date === d).map((m) => menu.get(m.recipeId)!), {}, size).kcal);
  return { meals, ms, days, total: shopTotal(shoppingList(menu, meals.map((m) => m.recipeId), portions, pricing, {}), new Set()) };
};
test("plans a full week, snacks too, close to the calorie goal", () => {
  for (const kcal of [1400, 2000, 2250, 2500]) {
    const { meals, days } = plan(kcal, 2, 0);
    assert.equal(meals.length, 7 * SLOTS.length);
    for (const day of days) assert.ok(Math.abs(day - kcal) <= kcal * 0.08, `${day} against ${kcal}`);
  }
});
test("still fits the budget", () => {
  for (const [kcal, max] of [[2000, 7000], [2250, 7500]]) {
    const { total } = plan(kcal, 2, max);
    assert.ok(total <= max, `${total} against ${max}`);
  }
});
test("fills one kind of meal and leaves the rest alone", () => {
  const week = "2026-12-28";
  const fill = (keep: ReturnType<typeof pickMeals>, only: "breakfast" | "snack") =>
    pickMeals({ week, keep, menu, portions: 2, budget: { min: 2000, max: 5000 }, pricing, have: new Set(), stock: {}, only });
  const snacks = fill([], "snack");
  assert.deepEqual(snacks.map((m) => m.slot), Array(7).fill("snack"));
  // two days already have a breakfast
  const kept = fill([], "breakfast").slice(0, 2);
  const added = fill([...snacks, ...kept], "breakfast");
  assert.deepEqual(added.map((m) => `${m.date} ${m.slot}`), weekDays(week).slice(2).map((d) => `${d} breakfast`));
  assert.deepEqual(fill([...kept, ...added], "breakfast"), []);
});
