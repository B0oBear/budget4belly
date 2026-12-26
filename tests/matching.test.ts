import assert from "node:assert/strict";
import { test } from "node:test";
import { matchItem } from "../src/lib/matching.ts";

const is = (pairs: Record<string, string | null>) => { for (const [name, id] of Object.entries(pairs)) assert.equal(matchItem(name), id, name); };

test("counts every kind of onion as onions", () => is({
  "JUST ESSENTIALS by ASDA Just Essentials Red Onions 1kg": "onion", "ASDA Organic Brown Onions": "onion", "Tesco Brown Onions Loose": "onion",
}));
test("leaves out things only made with them", () => is({
  "Pickled Onions 440g": null, "Cheese & Onion Crisps 6 x 25g": null, "Kettle Mature Cheddar & Red Onion Potato Chips 130g": null, "McCain Home Chips Straight Cut 1.6kg": "chips", "Baby Wrap Carrier": null, "Laundry Detergent Coconut Milk 1L": null,
}));
test("keeps food people avoid apart from the usual kind", () => {
  // each of these going in with the ordinary one would be wrong for allergies
  for (const [special, usual] of [["Gluten Free White Bread 500g", "White Bread 800g"], ["Gluten Free Penne 500g", "Penne Pasta 500g"], ["Oat Milk 1L", "Semi Skimmed Milk 2L"]]) {
    assert.ok(matchItem(usual), usual);
    assert.notEqual(matchItem(special), matchItem(usual), special);
  }
});
test("matches items the owner added by all their words", () => {
  const items = { "x-1": { id: "x-1", name: "Dragon fruit" } } as unknown as Parameters<typeof matchItem>[1];
  assert.equal(matchItem("Exotic Dragon Fruit 1 Pack", items), "x-1");
  assert.equal(matchItem("Dragon Noodles", items), null);
});
