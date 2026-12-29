import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { OwnRecipe } from "../src/lib/recipes.ts";

// lib files import each other without the .ts that Node wants
registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { sharedPrices } = await import("../src/lib/recipes.ts");

const recipe = (id: number, shared: boolean, ...ingredients: OwnRecipe["ingredients"]): OwnRecipe =>
  ({ id, name: `Stew ${id}`, slot: "dinner", servings: 2, portion: null, mins: 30, category: null, steps: ["Cook it."], ingredients, shared });
const theirs = recipe(1, true, { qty: 1, unit: "kg", name: "Chorizo Ring" }, { qty: 2, unit: "item", name: "carrots" });
const prices = { "my:g:chorizo ring": 250, "my:item:chorizo ring": 300, "my:g:secret sauce": 400, carrots: 90, "shop-7": 120 };

test("others get the owner's price for a custom ingredient in a shared recipe, and no other", () => {
  assert.deepEqual(sharedPrices([theirs], prices, {}), {
    "my:g:chorizo ring": { price: 250, source: "manual", shop: null, product: null, pricedOn: "" },
  });
});

test("using the same ingredient in a recipe of your own doesn't get you the owner's price", () => {
  const mine = recipe(2, false, { qty: 100, unit: "g", name: "secret sauce" });
  assert.deepEqual(Object.keys(sharedPrices([theirs, mine], prices, {})), ["my:g:chorizo ring"]);
  assert.deepEqual(sharedPrices([mine], prices, {}), {});
});
