import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import type { PlannedWeek } from "../src/lib/advice.ts";
import type { Item, Recipe } from "../src/lib/food.ts";

// lib files import each other without the .ts that Node wants
registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { INGREDIENTS } = await import("../src/lib/food.ts");
const { PLAN_COLUMNS, planRows, planWorkbook } = await import("../src/lib/mealPlanFile.ts");

const recipe = (id: string, uses: Recipe["uses"], name = id): Recipe => ({ id, name, slot: "dinner", uses, steps: [] });
const paste = { id: "item-0000000a", name: "Paste", pack: 100, unit: "g", price: 0, aisle: "Fridge", kcal: 200, protein: 5, veg: "", each: null, diet: "vegan", levels: {}, hasNutrition: true } as Item;
const week = (meals: PlannedWeek["meals"], recipes: Recipe[], size = 1): PlannedWeek => ({
  week: "2026-12-28", today: "2026-12-30", meals, menu: new Map(recipes.map((x) => [x.id, x])), people: 2, size, kcal: 2000, stock: {}, have: new Set(),
  pricing: { currency: "GBP", prices: {}, base: {}, items: { [paste.id]: paste } },
});

test("one row for each planned meal, in order, with one person's nutrition", () => {
  const w = week([
    { date: "2027-01-01", slot: "dinner", recipeId: "a" }, { date: "2026-12-28", slot: "snack", recipeId: "b" },
    { date: "2026-12-28", slot: "breakfast", recipeId: "a" }, { date: "2026-12-29", slot: "lunch", recipeId: "gone" },
  ], [recipe("a", { oats: 100 }, "Porridge"), recipe("b", { banana: 1 }, "Banana")], 2);
  assert.deepEqual(planRows(w), [
    ["Monday", "Breakfast", "Porridge", 740, 22, 120, 15, ""],
    ["Monday", "Snack", "Banana", 190, 2, 42, 1, ""],
    ["Friday", "Dinner", "Porridge", 740, 22, 120, 15, ""],
  ]);
});

test("notes say what's leftovers", () => {
  const w = week([{ date: "2026-12-28", slot: "dinner", recipeId: "a" }, { date: "2026-12-29", slot: "dinner", recipeId: "a", leftover: true }], [recipe("a", { oats: 100 })]);
  assert.deepEqual(planRows(w).map((r) => r[7]), ["Cook extra for Tuesday", "Leftovers from Monday"]);
});

test("a figure we don't know is blank or explained, never a silent 0", () => {
  const custom = "my:g:zaatar";
  const rows = (uses: Recipe["uses"]) => planRows(week([{ date: "2026-12-28", slot: "dinner", recipeId: "a" }], [recipe("a", uses)]))[0].slice(3);
  assert.deepEqual(rows({ [custom]: 10 }), ["", "", "", "", "Nutrition doesn't count Zaatar"]);
  assert.deepEqual(rows({ [paste.id]: 100 }), [200, 5, "", "", "Carbs and fat don't count Paste"]);
  assert.deepEqual(rows({ oats: 100, [paste.id]: 100 }), [570, 16, 60, 8, "Carbs and fat don't count Paste"]);
});

test("the workbook has the template's headings, and typed names stay text", () => {
  const files = unzipSync(planWorkbook([["Monday", "Lunch", "=1+1 <Fish & Chips>\u0001", 350, 12, 60, 7, ""]]));
  const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
  assert.deepEqual([...sheet.matchAll(/<t [^>]*>([^<]*)<\/t>/g)].map((m) => m[1]), [...PLAN_COLUMNS, "Monday", "Lunch", "=1+1 &lt;Fish &amp; Chips&gt;"]);
  assert.match(sheet, /<c r="D2" s="0"><v>350<\/v><\/c>/);
  assert.doesNotMatch(sheet, /<f>|r="H2"/);
});

test("every built-in ingredient's carbs and fat fit its calories", () => {
  // fibre has calories too, but isn't in the carbs
  const fibrous = new Set(["herbs", "raspberries", "chia", "cinnamon"]);
  for (const { id, kcal, protein, carbs, fat } of Object.values(INGREDIENTS)) {
    assert.ok(Number.isFinite(carbs) && Number.isFinite(fat), `${id} needs carbs and fat`);
    const sum = 4 * protein + 4 * carbs! + 9 * fat!;
    assert.ok(sum <= kcal * 1.08 + 4, `${id}: ${sum} kcal is over ${kcal}`);
    if (!fibrous.has(id)) assert.ok(sum >= kcal * 0.85 - 6, `${id}: ${sum} kcal is under ${kcal}`);
  }
});
