// What a household can't or won't eat, and the recipes that leaves.
// Allergies: the 14 regulated allergens listed by Allergy UK. Intolerances: the foods the NHS page names, plus coeliac
// disease. The tags are about typical UK own-brand products, and lean towards leaving food out. Labels still decide.
import { isChoice, sameAmount, type Exchanges } from "./exchanges";
import { baseId, ingredient, INGREDIENTS, isCustom, RECIPES, type Item, type Items, type Menu, type Part, type Ratings, type Recipe } from "./food";
import { toRecipe, type OwnRecipe } from "./recipes";

export type Diet = "any" | "pescatarian" | "vegetarian" | "lacto" | "ovo" | "vegan";
export type FoodNeeds = { diet: Diet; allergies: string[]; intolerances: string[]; avoid: string[] };

type Option = { id: string; label: string; hint?: string; blocks: string[] };

export const DIETS: (Option & { id: Diet })[] = [
  { id: "any", label: "No particular diet", blocks: [] },
  { id: "pescatarian", label: "Pescatarian", hint: "Fish, eggs and dairy, no meat", blocks: ["meat"] },
  { id: "vegetarian", label: "Vegetarian", hint: "Eggs and dairy, no meat or fish", blocks: ["meat", "fish", "crustaceans"] },
  { id: "lacto", label: "Lacto-vegetarian", hint: "Dairy, no eggs, meat or fish", blocks: ["meat", "fish", "crustaceans", "eggs"] },
  { id: "ovo", label: "Ovo-vegetarian", hint: "Eggs, no dairy, meat or fish", blocks: ["meat", "fish", "crustaceans", "milk"] },
  { id: "vegan", label: "Vegan", hint: "Nothing from animals", blocks: ["meat", "fish", "crustaceans", "eggs", "milk", "honey"] },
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
  { id: "caffeine", label: "Caffeine", hint: "Leaves out cocoa and chocolate", blocks: ["caffeine"] },
  { id: "alcohol", label: "Alcohol", hint: "Leaves out Dijon mustard and wine vinegar, which can have traces", blocks: ["alcohol"] },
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
  freshpeppers: "salicylates", cherrytomatoes: "histamine salicylates msg", cucumber: "salicylates", rocket: "salicylates",
  freshspinach: "histamine salicylates", celery: "celery", courgette: "salicylates", aubergine: "histamine salicylates",
  mushrooms: "salicylates msg", tenderstem: "salicylates", radish: "salicylates", avocado: "histamine salicylates", freshherbs: "salicylates",
  ginger: "salicylates", lemon: "histamine salicylates", lime: "histamine salicylates", orange: "histamine salicylates",
  satsuma: "histamine salicylates", strawberries: "histamine salicylates", blueberries: "salicylates", raspberries: "histamine salicylates",
  grapes: "salicylates", kiwi: "histamine salicylates", plum: "histamine salicylates", melon: "salicylates", peach: "salicylates",
  rye: "gluten", pitta: "gluten", bagelthins: "gluten", granola: "gluten oats nuts", wheatbiscuits: "gluten", oatcakes: "gluten oats",
  bulgur: "gluten", couscous: "gluten", barley: "gluten",
  greekyogurt: "milk lactose histamine", skyr: "milk lactose histamine", feta: "milk lactose histamine msg", mozzarella: "milk lactose",
  cottagecheese: "milk lactose", ricotta: "milk lactose", softcheese: "milk lactose", halloumi: "milk lactose histamine msg",
  hardcheese: "milk lactose histamine msg", hummus: "sesame", tempeh: "soya histamine", edamame: "soya",
  chickenbreast: "meat", turkeysteak: "meat", beefmince: "meat", beefsteak: "meat", pork: "meat",
  salmon: "fish", trout: "fish", cod: "fish", smokedsalmon: "fish histamine", mackerel: "fish histamine", haddock: "fish histamine",
  prawns: "crustaceans histamine",
  passata: "histamine salicylates msg", tomatopuree: "histamine salicylates msg", olives: "histamine salicylates", capers: "histamine salicylates",
  apricots: "sulphites salicylates", raisins: "salicylates", dates: "salicylates",
  almonds: "nuts salicylates", walnuts: "nuts histamine", cashews: "nuts histamine", peanuts: "peanuts histamine", almondbutter: "nuts salicylates",
  sesameseeds: "sesame", tahini: "sesame", sesameoil: "sesame", miso: "soya histamine msg", honey: "honey salicylates",
  dijon: "mustard sulphites histamine salicylates", vinegar: "sulphites histamine salicylates", harissa: "histamine salicylates",
  gochujang: "soya gluten histamine salicylates msg", sriracha: "histamine salicylates", thaipaste: "salicylates",
  pesto: "milk lactose nuts histamine salicylates msg", dfpesto: "salicylates",
  cocoa: "caffeine histamine salicylates", darkchocolate: "soya caffeine histamine salicylates",
  butter: "milk lactose", spreadable: "milk lactose", doublecream: "milk lactose", cremefraiche: "milk lactose histamine", wholegreek: "milk lactose histamine",
  redleicester: "milk lactose histamine msg", brie: "milk lactose histamine msg", paneer: "milk lactose", mascarpone: "milk lactose",
  // made with calf rennet, so not vegetarian
  parmesan: "meat milk lactose histamine msg",
  bacon: "meat histamine", sausages: "meat gluten sulphites", gammon: "meat histamine", porkchops: "meat", dicedpork: "meat", porkjoint: "meat", wholechicken: "meat",
  chickendrumsticks: "meat", chickenwings: "meat", cookedchicken: "meat", dicedbeef: "meat", mince15: "meat", lamblegjoint: "meat", lambsteak: "meat", lambmince: "meat", dicedlamb: "meat",
  tinnedmackerel: "fish histamine salicylates msg", sardinesoil: "fish histamine",
  tomato: "histamine salicylates msg", freshbroccoli: "salicylates", freshchilli: "salicylates", grapefruit: "histamine salicylates", turmericroot: "salicylates",
  frozenstrawberries: "histamine salicylates", frozenblueberries: "salicylates", frozenraspberries: "histamine salicylates", frozenblackberries: "salicylates",
  eggnoodles: "gluten eggs", spaghetti: "gluten", lasagne: "gluten", gnocchi: "gluten eggs", naan: "gluten milk lactose", bagels: "gluten", garlicbread: "gluten milk lactose",
  flour: "gluten", selfraising: "gluten", breadflour: "gluten", stuffing: "gluten", crackers: "gluten", cornflakes: "gluten", muesli: "gluten oats nuts milk lactose",
  almonddrink: "nuts salicylates", groundalmonds: "nuts salicylates", mixednuts: "nuts peanuts histamine salicylates",
  // some are made with beef or chicken, and nearly all with one of these
  gravy: "meat gluten soya milk lactose celery msg", chickenstock: "meat celery msg", beefstock: "meat gluten celery msg",
  mayo: "eggs mustard", ketchup: "celery histamine salicylates msg", pastasauce: "histamine salicylates msg", currypaste: "fish crustaceans salicylates",
  mintsauce: "gluten sulphites salicylates", cranberrysauce: "salicylates", applesauce: "salicylates", jam: "salicylates", coffee: "caffeine salicylates",
  oliveoil: "salicylates", blackpepper: "salicylates", peppercorns: "salicylates",
  chilli: "salicylates", cinnamon: "salicylates", coriander: "salicylates", turmeric: "salicylates",
};
/** What common brands often add or warn about. Counts for allergies and intolerances, not for diets. */
const MAYBE: Record<string, string> = {
  bread: "soya sesame", wraps: "soya", pasta: "soya mustard", noodles: "eggs soya", pb: "nuts sesame",
  gfbread: "soya lupin milk", gfveganbread: "lupin", stock: "gluten milk eggs soya mustard sulphites", curry: "celery gluten",
  coconut: "sulphites", fish: "crustaceans molluscs", dfcheese: "nuts", soyayogurt: "nuts", coconutyogurt: "nuts",
  rye: "soya sesame", pitta: "soya sesame", gfpitta: "eggs milk soya lupin", bagelthins: "eggs milk soya sesame",
  granola: "milk soya sesame peanuts sulphites", wheatbiscuits: "nuts", oatcakes: "milk nuts sesame", ricecakes: "milk soya sesame",
  bulgur: "soya mustard", couscous: "soya mustard", dfsoftcheese: "nuts soya",
  salmon: "crustaceans molluscs", trout: "crustaceans molluscs", cod: "crustaceans molluscs", haddock: "crustaceans molluscs",
  smokedsalmon: "crustaceans molluscs", mackerel: "crustaceans molluscs mustard", prawns: "fish molluscs sulphites",
  puylentils: "gluten celery mustard", olives: "sulphites benzoates", capers: "sulphites benzoates", raisins: "sulphites nuts", dates: "sulphites nuts",
  almonds: "peanuts sesame", walnuts: "peanuts sesame", cashews: "peanuts sesame", peanuts: "nuts sesame", almondbutter: "peanuts sesame",
  pumpkinseeds: "nuts peanuts sesame", chia: "gluten nuts peanuts sesame soya", sesameseeds: "nuts peanuts", tahini: "nuts peanuts", hummus: "sulphites",
  miso: "gluten fish", dijon: "gluten alcohol", vinegar: "alcohol", harissa: "sulphites celery mustard nuts", gochujang: "sesame alcohol",
  sriracha: "sulphites benzoates", thaipaste: "celery soya mustard", pesto: "peanuts eggs", dfpesto: "nuts soya",
  dfspread: "soya milk", sausages: "milk soya mustard celery", cookedchicken: "milk soya gluten", spaghetti: "soya mustard", lasagne: "eggs soya mustard",
  gnocchi: "milk sulphites", eggnoodles: "soya", naan: "eggs soya sesame", bagels: "eggs milk soya sesame", garlicbread: "soya sesame eggs", flour: "soya", selfraising: "soya",
  breadflour: "soya", stuffing: "celery milk soya eggs sulphites mustard", crackers: "milk sesame", cornflakes: "nuts peanuts milk", muesli: "sesame peanuts soya sulphites",
  bakingpowder: "gluten", chips: "gluten milk", groundalmonds: "peanuts sesame", mixednuts: "sesame", almonddrink: "soya", chickenstock: "gluten milk eggs soya mustard sulphites",
  beefstock: "milk eggs soya mustard sulphites", mayo: "milk sulphites", ketchup: "mustard", pastasauce: "celery milk gluten", currypaste: "molluscs soya celery mustard",
  applesauce: "sulphites", jam: "sulphites", coconutmilkfull: "sulphites", tinnedmackerel: "mustard crustaceans molluscs", sardinesoil: "crustaceans molluscs",
  garlicpuree: "sulphites", garlicgranules: "celery mustard sesame", oniongranules: "celery mustard sesame", blackpepper: "celery mustard sesame",
  cocoa: "milk nuts soya gluten", darkchocolate: "milk lactose nuts peanuts gluten", chilli: "mustard celery gluten",
};
/** What to use instead, best first. "" means the recipe works without it. */
const SWAPS: Record<string, string[]> = {
  bread: ["gfbread", "gfveganbread"], wraps: ["corntortillas"], pasta: ["gfpasta"], noodles: ["ricenoodles"],
  oats: ["gfoats"], oatdrink: ["soyadrink", "ricedrink"], milk: ["lfmilk", "oatdrink", "soyadrink", "ricedrink"],
  yogurt: ["lfyogurt", "soyayogurt", "coconutyogurt"], cheese: ["lfcheese", "dfcheese"],
  rye: ["gfbread", "gfveganbread"], pitta: ["gfpitta"], bagelthins: ["gfbread", "gfveganbread"], bulgur: ["quinoa"], couscous: ["quinoa"],
  barley: ["rice"], granola: ["oats", "gfoats"], oatcakes: ["ricecakes"],
  greekyogurt: ["lfyogurt", "soyayogurt", "coconutyogurt"], skyr: ["lfyogurt", "soyayogurt", "coconutyogurt"], feta: ["lfcheese", "dfcheese"],
  mozzarella: ["lfcheese", "dfcheese"], hardcheese: ["lfcheese", "dfcheese"], cottagecheese: ["dfsoftcheese"], ricotta: ["dfsoftcheese"],
  softcheese: ["dfsoftcheese"], honey: ["maple"], pesto: ["dfpesto"], gochujang: ["sriracha"], sesameoil: ["oil"], sesameseeds: [""],
  almonds: ["pumpkinseeds"], walnuts: ["pumpkinseeds"], cashews: ["pumpkinseeds"], peanuts: [""], pumpkinseeds: [""], chia: [""],
  dijon: [""], vinegar: [""], celery: [""], olives: [""], capers: [""], apricots: [""], raisins: [""], chilli: [""], cinnamon: [""],
  coriander: [""], turmeric: [""], freshherbs: [""], springonion: [""],
  butter: ["dfspread"], eggnoodles: ["noodles", "ricenoodles"], spaghetti: ["gfpasta"], chickenstock: ["stock", ""], beefstock: ["stock", ""],
  wholegreek: ["lfyogurt", "soyayogurt", "coconutyogurt"], cremefraiche: ["lfyogurt", "soyayogurt"],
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
function swapper(n: FoodNeeds, items: Items): (id: string) => string | undefined {
  const blocks = (options: Option[], ids: string[]) => options.filter((o) => ids.includes(o.id)).flatMap((o) => o.blocks);
  const diet = new Set(blocks(DIETS, [n.diet]));
  const strict = new Set([...blocks(ALLERGIES, n.allergies), ...blocks(INTOLERANCES, n.intolerances)]);
  const avoid = new Set(n.avoid);
  const fits = (id: string) =>
    !avoid.has(id) && !tags(CONTAINS, id).some((t) => diet.has(t) || strict.has(t)) && !tags(MAYBE, id).some((t) => strict.has(t));
  // nobody has checked a custom ingredient, so it passes here and fit marks the recipe
  const swap = (id: string): string | undefined => {
    const of = items[id]?.of;
    if (of) {
      const to = swap(of);
      return to === of ? id : to;
    }
    if (Object.hasOwn(items, id)) return itemFits(n, items[id]) === false ? undefined : id;
    return isCustom(id) || fits(id) ? id : SWAPS[id]?.find((s) => s === "" || fits(s));
  };
  return swap;
}

/** Whether a household can have a food, as it is. */
export function suits(n: FoodNeeds, items: Items): (id: string) => boolean {
  const swap = swapper(n, items);
  return (id) => isChoice(id, items) && swap(id) === id;
}

const isPicky = (n: FoodNeeds) => n.diet !== "any" || n.allergies.length + n.intolerances.length + n.avoid.length > 0;

/** A recipe with the user's exchanges (`mine`), the foods they added and the swaps for their food needs made. `misfits` are the ingredients with nothing that suits. */
function fit(n: FoodNeeds, swap: ReturnType<typeof swapper>, recipe: Recipe, items: Items, { swaps = {}, added = {} }: Exchanges[string] = {}): { recipe: Recipe; misfits: string[] } {
  /** What they chose instead, unless it no longer suits them or has gone. */
  const choice = (id: string) => {
    const to = swaps[baseId(id, items)];
    if (!to) return to;
    return isChoice(to, items) && swap(to) === to && sameAmount(id, to, 1, items) !== null ? to : undefined;
  };
  const uses: Recipe["uses"] = {};
  const parts: Part[] = [];
  const changes: string[] = [];
  const misfits: string[] = [];
  for (const [from, had] of Object.entries(recipe.uses)) {
    const chosen = choice(from);
    const to = chosen ?? swap(from);
    if (to === undefined) misfits.push(from);
    const id = to ?? from;
    const q = chosen ? sameAmount(from, chosen, had, items)! : had;
    if (id) uses[id] = (uses[id] ?? 0) + q;
    parts.push({ id, from, q, ...(chosen !== undefined && { mine: true }) });
    if (chosen === undefined && id !== from) {
      const name = ingredient(from, items).name.toLowerCase();
      changes.push(id ? `Use ${INGREDIENTS[id].name.toLowerCase()} instead of ${name}.` : `Leave out the ${name}.`);
    }
  }
  // like a swap, one that no longer suits them is left out
  const extras = Object.entries(added).filter(([id]) => isChoice(id, items) && swap(id) === id).map(([id, q]) => ({ id, q }));
  for (const { id, q } of extras) uses[id] = (uses[id] ?? 0) + q;
  const fitted: Recipe = { ...recipe, uses, parts };
  if (extras.length) fitted.added = extras;
  if (changes.length) fitted.changes = changes;
  fitted.lines = recipe.lines?.flatMap((l) => {
    const { id, mine: chosen } = parts.find((p) => p.from === l.id)!;
    if (id === l.id) return l;
    if (!id && !chosen) return [];
    const to = { ...l, id, from: l.id, name: id && ingredient(id, items).name.toLowerCase() };
    return chosen ? { ...to, food: id, mine: true, q: id ? sameAmount(l.id, id, l.q, items)! : 0 } : to;
  });
  const picky = isPicky(n);
  const unsure = [...parts.map((p) => (p.mine ? p.id : p.from)), ...extras.map((x) => x.id)].filter((id) => {
    const { of, aisle } = items[id] ?? {};
    if (isCustom(id)) return picky;
    // a brand can add things the plain food doesn't have, except to fruit and veg
    if (of && picky && aisle !== "Fruit and veg") return true;
    const item = items[of ?? id];
    return !!item && itemFits(n, item) === undefined;
  });
  if (unsure.length) fitted.unchecked = [...new Set(unsure)].map((id) => ingredient(id, items).name.toLowerCase());
  return { recipe: fitted, misfits };
}

/** The ingredients that keep a recipe off this household's menu. `recipe` is how it looks with their exchanges, for swapping those too. */
export function clashes(n: FoodNeeds, x: Recipe, items: Items, exchanges: Exchanges): { recipe: Recipe; names: string[] } {
  const { recipe, misfits } = fit(n, swapper(n, items), x, items, exchanges[x.id]);
  return { recipe, names: misfits.map((id) => ingredient(id, items).name) };
}

/** The recipes this household can eat, ours and their own, with the ingredients they've exchanged, and others swapped where that's what makes
 *  one fit. Without `ratings`, planPool offers meals they've rated thumbs down. */
export function menuFor(n: FoodNeeds, own: OwnRecipe[], items: Items, exchanges: Exchanges, ratings: Ratings = {}): Menu {
  const swap = swapper(n, items);
  const menu: Menu = new Map();
  for (const x of [...RECIPES, ...own.map((o) => toRecipe(o, items))]) {
    const { recipe, misfits } = fit(n, swap, x, items, exchanges[x.id]);
    if (misfits.length) continue;
    if (ratings[x.id]) recipe.rating = ratings[x.id];
    menu.set(x.id, recipe);
  }
  return menu;
}
