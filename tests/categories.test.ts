import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";

// lib files import each other without the .ts that Node wants
registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { BUILT_IN, CATEGORIES, categoryName, categoryOf, sortCategories } = await import("../src/lib/categories.ts");
const { INGREDIENTS, nutrition, RECIPES } = await import("../src/lib/food.ts");
const { allTags, checkTags } = await import("../src/lib/tags.ts");
const { checkRecipe, toRecipe } = await import("../src/lib/recipes.ts");
const { readRows, readText } = await import("../src/lib/importMeals.ts");

test("every built-in recipe is in a category, and nothing else is", () => {
  assert.deepEqual(RECIPES.filter((x) => !BUILT_IN.has(x.id)).map((x) => x.id), []);
  const ids = new Set(RECIPES.map((x) => x.id));
  assert.deepEqual([...BUILT_IN.keys()].filter((id) => !ids.has(id)), []);
});
test("a typed category is ours when it's nearly the same, or a new one", () => {
  assert.equal(categoryName("soup"), "Soups");
  assert.equal(categoryName("main meal"), "Main Meals");
  assert.equal(categoryName("CURRY"), "Curries");
  assert.equal(categoryName("slow cooker"), "Slow Cooker");
});
test("ours come first, then people's own, then Other", () => {
  assert.deepEqual(sortCategories(["Other", "Slow Cooker", "Soups", "Batch Cooking", "Main Meals"]), ["Main Meals", "Soups", "Batch Cooking", "Slow Cooker", "Other"]);
  assert.equal(categoryOf({ id: "own-1" }), "Other");
  assert.equal(new Set(CATEGORIES).size, CATEGORIES.length);
});

test("retired recipes are gone, and what replaced them is there", () => {
  const ids = new Set(RECIPES.map((x) => x.id));
  const moves = [...readFileSync("drizzle/0020_retired_recipes.sql", "utf8").matchAll(/UPDATE `meals` SET `recipe_id` = '([\w-]+)' WHERE `recipe_id` = '([\w-]+)'/g)];
  assert.equal(moves.length, 8);
  for (const [, to, from] of moves) assert.ok(ids.has(to) && !ids.has(from), from);
});
test("every built-in recipe is complete", () => {
  assert.equal(new Set(RECIPES.map((x) => x.id)).size, RECIPES.length);
  assert.equal(new Set(RECIPES.map((x) => x.name)).size, RECIPES.length);
  for (const x of RECIPES) {
    assert.deepEqual(Object.keys(x.uses).filter((id) => !INGREDIENTS[id]), [], x.id);
    assert.ok(x.steps.length && x.mins, x.id);
    const { kcal } = nutrition([x], {});
    const [low, high] = { breakfast: [300, 520], lunch: [380, 600], dinner: [480, 760], snack: [70, 330] }[x.slot];
    assert.ok(kcal >= low && kcal <= high, `${x.id} is ${kcal} kcal`);
  }
});
test("the owner's recipes show as shared, and anyone's own as theirs", () => {
  const own = { ...checkRecipe(meal), id: 7 };
  assert.equal(toRecipe(own, {}).own, true);
  assert.equal(toRecipe({ ...own, shared: true }, {}).own, false);
  assert.equal(toRecipe({ ...own, shared: true }, {}).id, "own-7");
});
test("tags are tidied, and match ones already used", () => {
  assert.deepEqual(checkTags(["  nan's   fave ", "Good in a pinch"], ["Nan's Fave"]), ["Nan's Fave", "Good in a pinch"]);
  assert.deepEqual(checkTags(["Quick", "quick"], []), ["Quick"]);
  assert.throws(() => checkTags([" "], []), /Type a tag/);
  assert.throws(() => checkTags(["x".repeat(31)], []), /under 30/);
  assert.throws(() => checkTags(Array.from({ length: 11 }, (_, i) => `t${i}`), []), /up to 10/);
  assert.deepEqual(allTags({ a: ["b", "a"], c: ["b"] }), ["a", "b"]);
});

const meal = { name: "leek soup", slot: "lunch", servings: 2, ingredients: [{ qty: 2, unit: "item", name: "Leeks" }], steps: ["Simmer."] };
test("recipes can have a category or go without", () => {
  assert.equal(checkRecipe({ ...meal, category: " soup " }).category, "Soups");
  assert.equal(checkRecipe(meal).category, null);
  assert.throws(() => checkRecipe({ ...meal, category: "x".repeat(31) }), /category/);
});
test("both templates can give a category", () => {
  const { meals, problems } = readText("MEAL: Leek Soup\nTYPE: lunch\nCATEGORY: soup\nSERVINGS: 2\nINGREDIENTS:\n- 2 leeks\nSTEPS:\n1. Simmer.");
  assert.deepEqual(problems, []);
  assert.equal(meals[0].category, "Soups");
  const rows = [
    ["Meal name", "Meal type", "Servings", "Portion weight (optional)", "Minutes (optional)", "Ingredient", "Quantity", "Unit", "Step", "Category (optional)"],
    ["Leek Soup", "lunch", "2", "", "", "Leeks", "2", "whole", "Simmer.", "soup"],
  ];
  const read = readRows(rows);
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.meals.map((m) => m.category), ["Soups"]);
  // templates downloaded before there was a category column
  assert.deepEqual(readRows(rows.map((r) => r.slice(0, 9))).meals.map((m) => m.category), [null]);
});
