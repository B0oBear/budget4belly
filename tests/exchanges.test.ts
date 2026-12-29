import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { FoodNeeds } from "../src/lib/needs.ts";
import type { OwnRecipe } from "../src/lib/recipes.ts";

// lib files import each other without the .ts that Node wants
registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { INGREDIENTS, RECIPES, shoppingList } = await import("../src/lib/food.ts");
const { clashes, menuFor, suits } = await import("../src/lib/needs.ts");
const { ALIKE_IDS, options, sameAmount, search, usualAmount } = await import("../src/lib/exchanges.ts");
const { checkRecipe, copyRecipe, toRecipe } = await import("../src/lib/recipes.ts");

const needs = (x: Partial<FoodNeeds> = {}): FoodNeeds => ({ diet: "any", allergies: [], intolerances: [], avoid: [], ...x });
const stew = RECIPES.find((x) => x.uses.hardcheese && x.uses.kale)!;
const own: OwnRecipe = {
  id: 1, name: "Chicken Stew", slot: "dinner", servings: 2, portion: null, mins: 30, category: null, steps: ["Cook it."],
  ingredients: [{ qty: 200, unit: "g", name: "chicken thighs" }, { qty: 2, unit: "item", name: "carrots" }, { qty: 1, unit: "item", name: "chorizo ring" }],
};

test("an exchange changes what the recipe uses and what the shop buys, in that recipe only", () => {
  const menu = menuFor(needs(), [], {}, { [stew.id]: { swaps: { hardcheese: "cheese" } } });
  const x = menu.get(stew.id)!;
  assert.equal(x.uses.cheese, stew.uses.hardcheese);
  assert.equal(x.uses.hardcheese, undefined);
  assert.equal(x.changes, undefined);
  assert.deepEqual(x.parts!.find((p) => p.mine), { id: "cheese", from: "hardcheese", q: stew.uses.hardcheese, mine: true });
  const list = shoppingList(menu, [stew.id], 2, { currency: "GBP", prices: {}, base: {}, items: {} }, {}).map((i) => i.ing.id);
  assert.ok(list.includes("cheese") && !list.includes("hardcheese"));
  const other = RECIPES.find((r) => r.uses.hardcheese && r.id !== stew.id)!;
  assert.deepEqual(menu.get(other.id)!.uses, other.uses);
});
test("left out ingredients aren't bought", () => {
  const x = menuFor(needs(), [], {}, { [stew.id]: { swaps: { hardcheese: "" } } }).get(stew.id)!;
  assert.ok(!("hardcheese" in x.uses) && !("" in x.uses));
});
test("an exchange that doesn't suit the household, or has gone, is ignored", () => {
  const milk = menuFor(needs({ allergies: ["milk"] }), [], {}, { [stew.id]: { swaps: { hardcheese: "cheese" } } }).get(stew.id);
  assert.ok(milk && !milk.uses.cheese);
  assert.deepEqual(menuFor(needs(), [], {}, { [stew.id]: { swaps: { hardcheese: "item-00000000" } } }).get(stew.id)!.uses, stew.uses);
});
test("an exchange can make a recipe fit, line by line", () => {
  const veg = needs({ diet: "vegetarian" });
  assert.equal(menuFor(veg, [own], {}, {}).has("own-1"), false);
  const swaps = { "own-1": { swaps: { chicken: "tofu", "my:item:chorizo ring": "" } } };
  const x = menuFor(veg, [own], {}, swaps).get("own-1")!;
  assert.equal(x.uses.tofu, 100);
  assert.deepEqual(x.lines!.map((l) => [l.id, l.q, !!l.mine]), [["tofu", 100, true], ["carrot", 80, false], ["", 0, true]]);
  assert.equal(x.unchecked, undefined);
});
test("a recipe that still doesn't fit keeps the exchanges made so far", () => {
  const x = RECIPES.find((r) => r.uses.bacon)!;
  const { names, recipe } = clashes(needs({ diet: "vegetarian" }), x, {}, { [x.id]: { swaps: { bacon: "mushrooms" } } });
  assert.ok(!names.includes("Bacon"));
  assert.ok(recipe.uses.mushrooms);
});
test("amounts go by weight, count and strength", () => {
  assert.equal(sameAmount("hardcheese", "cheese", 20, {}), 20);
  assert.equal(sameAmount("bread", "gfbread", 2, {}), 2);
  assert.equal(sameAmount("bread", "rice", 2, {}), 80);
  assert.equal(sameAmount("garlic", "garlicgranules", 2, {}), 2);
  assert.equal(sameAmount("my:item:chorizo ring", "bacon", 1, {}), null);
});
test("suggests foods like it first, and finds others by any of their names", () => {
  const any = suits(needs(), {});
  const ids = (from: string, typed: string, can = any) => options(from, typed, {}, can).map((i) => i.id);
  assert.deepEqual(ids("hardcheese", "").slice(0, 2), ["parmesan", "cheese"]);
  assert.ok(!ids("hardcheese", "", suits(needs({ diet: "vegetarian" }), {})).includes("parmesan"));
  assert.deepEqual(ids("hardcheese", "mature cheddar"), ["cheese"]);
  assert.deepEqual(ids("hardcheese", "zzz"), []);
});
test("every suggestion is one of our ingredients", () => assert.deepEqual(ALIKE_IDS.filter((id) => !INGREDIENTS[id]), []));

const bolognese = RECIPES.find((x) => x.id === "lentil-bolognese")!;
test("a food someone adds is used and bought, and the recipe itself stays the same", () => {
  const before = structuredClone(bolognese);
  const x = menuFor(needs(), [], {}, { [bolognese.id]: { added: { mince15: 100, carrot: 20 } } }).get(bolognese.id)!;
  assert.deepEqual(x.uses, { ...bolognese.uses, mince15: 100, carrot: bolognese.uses.carrot + 20 });
  assert.deepEqual(x.added, [{ id: "mince15", q: 100 }, { id: "carrot", q: 20 }]);
  assert.deepEqual(bolognese, before);
  assert.equal(menuFor(needs(), [], {}, {}).get(bolognese.id)!.added, undefined);
});
test("an added food that doesn't suit the household, or has gone, is ignored", () => {
  const added = { mince15: 100, "item-00000000": 5 };
  const x = menuFor(needs({ diet: "vegetarian" }), [], {}, { [bolognese.id]: { added } }).get(bolognese.id)!;
  assert.deepEqual([x.uses, x.added], [bolognese.uses, undefined]);
});
test("finds foods to add by any of their names", () => {
  assert.ok(search("beef mince", {}, suits(needs(), {})).some((i) => i.id === "beefmince"));
  assert.deepEqual(search("beef mince", {}, suits(needs({ diet: "vegan" }), {})), []);
  assert.deepEqual(search(" ", {}, () => true), []);
  assert.ok(usualAmount("mince")! > 0);
});
test("a copy of any recipe can be saved, and uses the same amounts to the nearest gram", () => {
  const near = (a: Record<string, number>, b: Record<string, number>) => {
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
    for (const id in a) assert.ok(Math.abs(a[id] - b[id]) < 0.2, `${id}: ${a[id]} and ${b[id]}`);
  };
  const again = (x: typeof bolognese) => toRecipe({ ...checkRecipe(copyRecipe(x, {}, 3)), id: 9 }, {});
  for (const x of menuFor(needs(), [], {}, {}).values()) near(again(x).uses, x.uses);
  const changed = menuFor(needs(), [own], {}, {
    [bolognese.id]: { swaps: { lentils: "" }, added: { mince15: 100 } }, "own-1": { swaps: { chicken: "tofu" }, added: { bread: 1 } },
  });
  for (const id of [bolognese.id, "own-1"]) near(again(changed.get(id)!).uses, changed.get(id)!.uses);
  assert.equal(copyRecipe(changed.get(bolognese.id)!, {}, 2).name, "Lentil Bolognese With Beef Mince");
});
test("a copy keeps the exact product someone chose", () => {
  const items = { "shop-7": { ...INGREDIENTS.carrot, id: "shop-7", name: "Organic Carrots 1kg", of: "carrot", pack: 1000 } } as never;
  const x = menuFor(needs(), [{ ...own, ingredients: [{ qty: 200, unit: "g", name: "carrots", product: 7 }] }], items, {}).get("own-1")!;
  assert.deepEqual(copyRecipe(x, items, 2).ingredients, [{ qty: 200, unit: "g", name: INGREDIENTS.carrot.name, product: 7 }]);
});
