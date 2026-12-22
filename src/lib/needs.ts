// What a household can't or won't eat, and the recipes that leaves.
// Allergies: the 14 regulated allergens listed by Allergy UK. Intolerances: the foods the NHS page names, plus coeliac
// disease. The tags are about typical UK own-brand products, and lean towards leaving food out. Labels still decide.
import { customIn, ingredient, INGREDIENTS, isCustom, RECIPES, type Item, type Items, type Menu, type Ratings, type Recipe } from "./food";
import { toRecipe, type OwnRecipe } from "./recipes";

export type Diet = "any" | "pescatarian" | "vegetarian" | "lacto" | "ovo" | "vegan";
export type FoodNeeds = { diet: Diet; allergies: string[]; intolerances: string[]; avoid: string[] };

type Option = { id: string; label: string; hint?: string; blocks: string[] };

export const DIETS: (Option & { id: Diet })[] = [
  { id: "any", label: "No particular diet", blocks: [] },
  { id: "pescatarian", label: "Pescatarian", hint: "Fish, eggs and dairy, no meat", blocks: ["meat"] },
  { id: "vegetarian", label: "Vegetarian", hint: "Eggs and dairy, no meat or fish", blocks: ["meat", "fish"] },
  { id: "lacto", label: "Lacto-vegetarian", hint: "Dairy, no eggs, meat or fish", blocks: ["meat", "fish", "eggs"] },
  { id: "ovo", label: "Ovo-vegetarian", hint: "Eggs, no dairy, meat or fish", blocks: ["meat", "fish", "milk"] },
  { id: "vegan", label: "Vegan", hint: "Nothing from animals", blocks: ["meat", "fish", "eggs", "milk"] },
];

export const ALLERGIES: Option[] = [
  { id: "celery", label: "Celery", hint: "Including celeriac and many stock cubes", blocks: ["celery"] },
  { id: "gluten", label: "Cereals containing gluten", hint: "Wheat, rye, barley and oats", blocks: ["gluten", "oats"] },
  { id: "crustaceans", label: "Crustaceans", hint: "Prawns, crab, lobster", blocks: ["crustaceans"] },
  { id: "eggs", label: "Eggs", blocks: ["eggs"] },
  { id: "fish", label: "Fish", blocks: ["fish"] },
  { id: "lupin", label: "Lupin", hint: "In some flours and breads", blocks: ["lupin"] },
  { id: "milk", label: "Milk", hint: "Including cheese, yogurt and butter", blocks: ["milk"] },
  { id: "molluscs", label: "Molluscs", hint: "Mussels, oysters, squid", blocks: ["molluscs"] },
  { id: "mustard", label: "Mustard", hint: "Including many curry powders", blocks: ["mustard"] },
  { id: "peanuts", label: "Peanuts", blocks: ["peanuts"] },
  { id: "sesame", label: "Sesame", blocks: ["sesame"] },
  { id: "soya", label: "Soya", hint: "Tofu, soy sauce and many breads", blocks: ["soya"] },
  { id: "sulphites", label: "Sulphur dioxide and sulphites", blocks: ["sulphites"] },
  { id: "nuts", label: "Tree nuts", hint: "Almonds, hazelnuts, walnuts, cashews and others", blocks: ["nuts"] },
];

export const INTOLERANCES: Option[] = [
  { id: "lactose", label: "Lactose", hint: "The sugar in milk and dairy", blocks: ["lactose"] },
  { id: "gluten", label: "Gluten", hint: "Wheat, rye and barley", blocks: ["gluten"] },
  { id: "coeliac", label: "Coeliac disease", hint: "Uses gluten-free products, including gluten-free oats", blocks: ["gluten"] },
  { id: "histamine", label: "Histamine", hint: "Leaves out the main sources, such as cheese, tomatoes and tinned fish", blocks: ["histamine"] },
  { id: "salicylates", label: "Salicylates", hint: "Leaves out the main sources, such as spices, herbs, tomatoes and berries", blocks: ["salicylates"] },
  { id: "msg", label: "Monosodium glutamate (MSG)", hint: "Leaves out stock cubes, soy sauce, tomatoes and cheese", blocks: ["msg"] },
  { id: "sulphites", label: "Sulphites", blocks: ["sulphites"] },
  { id: "benzoates", label: "Benzoates", hint: "A preservative in some sauces, soft drinks and jams", blocks: ["benzoates"] },
  { id: "caffeine", label: "Caffeine", hint: "None of our recipes use it", blocks: ["caffeine"] },
  { id: "alcohol", label: "Alcohol", hint: "None of our recipes use it", blocks: ["alcohol"] },
];

/** What each ingredient contains. Untagged ones (plain veg, rice, pulses) contain nothing listed above. */
const CONTAINS: Record<string, string> = {
  bread: "gluten", wraps: "gluten", pasta: "gluten", noodles: "gluten", oats: "gluten oats", oatdrink: "gluten oats", gfoats: "oats",
  gfbread: "eggs", gfveganbread: "soya",
  milk: "milk lactose", yogurt: "milk lactose histamine", cheese: "milk lactose histamine msg",
  lfmilk: "milk", lfyogurt: "milk histamine", lfcheese: "milk histamine msg",
  soyadrink: "soya", soyayogurt: "soya", tofu: "soya", eggs: "eggs",
  chicken: "meat", mince: "meat", fish: "fish", tuna: "fish histamine", sardines: "fish histamine salicylates msg",
  pb: "peanuts", soy: "soya gluten histamine msg benzoates", tamari: "soya histamine msg", stock: "celery msg",
  curry: "mustard salicylates", cumin: "salicylates", paprika: "salicylates", herbs: "salicylates",
  tomatoes: "histamine salicylates msg", beans: "histamine salicylates msg", spinach: "histamine salicylates",
  berries: "salicylates", peppers: "salicylates", broccoli: "salicylates", sweetpotato: "salicylates",
};
/** What common brands often add or warn about. Counts for allergies and intolerances, not for diets. */
const MAYBE: Record<string, string> = {
  bread: "soya sesame", wraps: "soya", pasta: "soya mustard", noodles: "eggs soya", pb: "nuts sesame",
  gfbread: "soya lupin milk", gfveganbread: "lupin", stock: "gluten milk eggs soya mustard sulphites", curry: "celery gluten",
  coconut: "sulphites", fish: "crustaceans molluscs", dfcheese: "nuts", soyayogurt: "nuts", coconutyogurt: "nuts",
};
/** What to use instead, best first. "" means the recipe works without it. */
const SWAPS: Record<string, string[]> = {
  bread: ["gfbread", "gfveganbread"], wraps: ["corntortillas"], pasta: ["gfpasta"], noodles: ["ricenoodles"],
  oats: ["gfoats"], oatdrink: ["soyadrink", "ricedrink"], milk: ["lfmilk", "oatdrink", "soyadrink", "ricedrink"],
  yogurt: ["lfyogurt", "soyayogurt", "coconutyogurt"], cheese: ["lfcheese", "dfcheese"],
  soy: ["tamari", ""], curry: ["cumin"], stock: [""], paprika: [""], herbs: [""], garlic: [""], onion: [""],
};
const tags = (list: Record<string, string>, id: string) => (list[id] ? list[id].split(" ") : []);

/** Foods someone can rule out one by one: everything the recipes use before any swaps. */
export const FOODS = [...new Set(RECIPES.flatMap((x) => Object.keys(x.uses)))].map((id) => INGREDIENTS[id])
  .sort((a, b) => a.name.localeCompare(b.name));

/** True when anything on a label could matter to this household. */
export const mustCheckLabels = (n: FoodNeeds) => n.allergies.length + n.intolerances.length > 0;

/** Whether an item the owner added suits a household. Undefined when we can't tell. */
function itemFits(n: FoodNeeds, { diet, levels }: Item): boolean | undefined {
  const suits: Record<Diet, boolean> = {
    any: true, pescatarian: diet !== "meat", vegetarian: diet === "vegan" || diet === "vegetarian", vegan: diet === "vegan",
    lacto: diet === "vegan" || (diet === "vegetarian" && levels.eggs !== "yes"), ovo: diet === "vegan" || (diet === "vegetarian" && levels.milk !== "yes"),
  };
  if (!suits[n.diet]) return false;
  // the owner isn't asked about lactose, and gluten covers coeliac disease
  const known: Record<string, string> = { lactose: "milk", coeliac: "gluten" };
  const all = [...n.allergies, ...n.intolerances].map((id) => levels[known[id] ?? id]);
  if (all.some((l) => l === "yes" || l === "maybe")) return false;
  // a food they've ruled out could be in anything
  return all.includes(undefined as never) || n.avoid.length ? undefined : true;
}

/** What this household uses for an ingredient: itself, a swap, "" to leave it out, or undefined when nothing fits. */
function swapper(n: FoodNeeds, items: Items) {
  const blocks = (options: Option[], ids: string[]) => options.filter((o) => ids.includes(o.id)).flatMap((o) => o.blocks);
  const diet = new Set(blocks(DIETS, [n.diet]));
  const strict = new Set([...blocks(ALLERGIES, n.allergies), ...blocks(INTOLERANCES, n.intolerances)]);
  const avoid = new Set(n.avoid);
  const fits = (id: string) =>
    !avoid.has(id) && !tags(CONTAINS, id).some((t) => diet.has(t) || strict.has(t)) && !tags(MAYBE, id).some((t) => strict.has(t));
  // nobody has checked a custom ingredient, so it passes here and menuFor marks the recipe
  return (id: string) => Object.hasOwn(items, id) ? (itemFits(n, items[id]) === false ? undefined : id) : (isCustom(id) || fits(id) ? id : SWAPS[id]?.find((s) => s === "" || fits(s)));
}

/** The ingredients that keep a recipe off this household's menu. */
export const clashes = (n: FoodNeeds, x: Recipe, items: Items) => {
  const swap = swapper(n, items);
  return Object.keys(x.uses).filter((id) => swap(id) === undefined).map((id) => ingredient(id, items).name);
};

/** The recipes this household can eat, ours and their own, with ingredients swapped where that's what makes one fit.
 *  Without `ratings`, planPool offers meals they've rated thumbs down. */
export function menuFor(n: FoodNeeds, own: OwnRecipe[], items: Items, ratings: Ratings = {}): Menu {
  const swap = swapper(n, items);
  const picky = n.diet !== "any" || n.allergies.length + n.intolerances.length + n.avoid.length > 0;
  const menu: Menu = new Map();
  for (const recipe of [...RECIPES, ...own.map((x) => toRecipe(x, items))]) {
    const uses: Recipe["uses"] = {};
    const changes: string[] = [];
    let ok = true;
    for (const [id, q] of Object.entries(recipe.uses)) {
      const use = swap(id);
      if (use === undefined) {
        ok = false;
        break;
      }
      if (use) uses[use] = (uses[use] ?? 0) + q;
      if (use !== id) {
        const name = INGREDIENTS[id].name.toLowerCase();
        changes.push(use ? `Use ${INGREDIENTS[use].name.toLowerCase()} instead of ${name}.` : `Leave out the ${name}.`);
      }
    }
    if (!ok) continue;
    const fitted: Recipe = changes.length ? { ...recipe, uses, changes } : { ...recipe };
    if (changes.length) {
      fitted.lines = recipe.lines?.flatMap((l) => {
        const to = swap(l.id);
        return to === l.id ? l : to ? { ...l, id: to, name: ingredient(to, items).name.toLowerCase() } : [];
      });
    }
    const unsure = [...(picky ? customIn(recipe) : []), ...Object.keys(recipe.uses).filter((id) => Object.hasOwn(items, id) && itemFits(n, items[id]) === undefined)];
    if (unsure.length) fitted.unchecked = unsure.map((id) => ingredient(id, items).name.toLowerCase());
    if (ratings[recipe.id]) fitted.rating = ratings[recipe.id];
    menu.set(recipe.id, fitted);
  }
  return menu;
}
