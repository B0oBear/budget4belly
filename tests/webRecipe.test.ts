import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// lib files import each other without the .ts that Node wants
registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { checkLink, readIngredient, readPage } = await import("../src/lib/webRecipe.ts");
const { checkRecipe } = await import("../src/lib/recipes.ts");

const read = (s: string) => readIngredient(s, {}).map((l) => [l.qty, l.unit, l.name]);

test("reads ingredients the way websites write them", () => {
  for (const [line, ...want] of [
    ["4 sweet potatoes (about 800g/1lb 12oz), cut into wedges", 4, "item", "sweet potatoes"],
    ["60g/2¼oz unsalted butter (or vegan alternative)", 60, "g", "unsalted butter"],
    ["1½ tbsp tomato purée", 1.5, "tbsp", "tomato purée"],
    ["1–2 tbsp chipotle paste", 2, "tbsp", "chipotle paste"],
    ["1 x 570g jar or 2 x 400g/14oz tins black beans, or cannellini beans", 2, "tin", "black beans"],
    ["2 tsp agave syrup or brown sugar", 2, "tsp", "brown sugar"],
    ["2 tsp toasted sesame seeds", 2, "tsp", "sesame seeds"],
    ["400g can chopped tomatoes", 1, "tin", "chopped tomatoes"],
    ["1 (14 oz) can black beans, drained", 1, "tin", "black beans"],
    ["2 x 150g/5½oz salmon fillets", 300, "g", "salmon fillets"],
    ["1kg/2lb 4oz potatoes, peeled", 1, "kg", "potatoes"],
    ["1 lb 4 oz minced beef", 20, "oz", "minced beef"],
    ["600g boneless, skinless chicken thighs", 600, "g", "chicken thighs"],
    ["2 large free-range eggs, beaten", 2, "item", "eggs"],
    ["1/2 cup finely chopped onion", 0.5, "cup", "onion"],
    ["juice of ½ lemon", 0.5, "item", "lemon"],
    ["1 tbsp olive oil, plus extra for frying", 1, "tbsp", "olive oil"],
    ["a pinch of salt", 0.125, "tsp", "salt"],
    ["2.5cm/1in piece fresh ginger, grated", null, "g", "fresh ginger"],
    ["30 g / 2 tbsp unsalted butter OR ghee", 30, "g", "unsalted butter"],
    ["6 cloves garlic (minced (or crushed))", 6, "clove", "garlic"],
    ["handful of walnuts", null, "tsp", "walnuts"],
    ["toasted flaked almonds, to serve", null, "g", "toasted flaked almonds"],
  ] as const) assert.deepEqual(read(line), [want], line);
  assert.deepEqual(read("salt and freshly ground black pepper"), [[0.125, "tsp", "salt"], [0.125, "tsp", "black pepper"]]);
  assert.deepEqual(read("1 tsp EACH turmeric, ground cumin and mustard powder").map((l) => l[2]), ["turmeric", "ground cumin", "mustard powder"]);
});

const page = (data: unknown) => `<html><script type="application/ld+json">{"@type":"WebSite"}</script><script type='application/ld+json'>${JSON.stringify(data)}</script></html>`;

test("reads a page into a recipe that can be saved", () => {
  const x = readPage(page({ "@graph": [{
    "@type": ["Recipe"], name: "Mac &amp; cheese", recipeYield: ["4", "4 servings"], prepTime: "PT10M", cookTime: "PT1H", recipeCategory: "Main course",
    recipeIngredient: ["200g pasta", "100g/3½oz cheddar", "500ml boiling water"],
    recipeInstructions: [{ "@type": "HowToSection", itemListElement: [{ "@type": "HowToStep", text: "<p>Boil the pasta.</p>" }] }, { "@type": "HowToStep", text: `${"Stir it well. ".repeat(50)}` }],
  }] }), "https://www.example.com/mac", {});
  assert.ok(x);
  assert.deepEqual([x.name, x.slot, x.servings, x.mins, x.site], ["Mac & cheese", "dinner", 4, 70, "example.com"]);
  assert.deepEqual(x.ingredients.map((l) => l.name), ["pasta", "cheddar"]);
  assert.equal(x.steps[0], "Boil the pasta.");
  assert.equal(checkRecipe({ ...x, portion: null, category: null }).name, "Mac & Cheese");
  assert.equal(readPage("<html>No recipe</html>", "https://example.com/", {}), null);
  assert.equal(readPage('<script type="application/ld+json">{oops</script>', "https://example.com/", {}), null);
});

test("only opens public websites", () => {
  assert.equal(checkLink(" www.bbc.co.uk/food/recipes/x#top "), "https://www.bbc.co.uk/food/recipes/x");
  for (const bad of ["", "soup", "ftp://example.com/", "file:///etc/passwd", "http://localhost/", "http://127.0.0.1/", "http://2130706433/", "http://[::1]/", "http://169.254.169.254/", "https://example.com:8080/", "https://a:b@example.com/", "http://db.internal/", "javascript:alert(1)"]) {
    assert.throws(() => checkLink(bad), /Paste the full link/, bad);
  }
});
