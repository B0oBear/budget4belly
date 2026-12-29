// Recipes people add themselves: checking what they typed, and turning it into a Recipe the planner can use.
// Ingredients are free text. A name that is exactly one of ours (or a plain synonym) gets its price, nutrition and
// allergens, and so does the exact name of an item the owner added; anything else becomes a custom ingredient (customId in lib/food.ts) that nobody has checked.
import type { BasePrice } from "./basePrice";
import { baseId, customId, customIn, ingredient, INGREDIENTS, productId, SLOTS, type Item, type Items, type Recipe, type Slot } from "./food";
import { categoryName, categoryOf } from "./categories";
import { titleCase } from "./titleCase";
import { UserError } from "./userError";

export type Unit = "g" | "kg" | "oz" | "lb" | "ml" | "l" | "fl oz" | "pint" | "tsp" | "tbsp" | "cup" | "item" | "slice" | "clove" | "tin" | "pack";
/** `product` is the exact supermarket product they chose (its id in `products`), when it isn't just the cheapest. */
export type Line = { qty: number; unit: Unit; name: string; product?: number };
export type RecipeInput = {
  name: string; slot: Slot; servings: number;
  /** Grams in one portion, when they gave it. */
  portion: number | null;
  mins: number | null;
  /** One of ours or their own (lib/categories.ts). */
  category: string | null;
  /** For the whole recipe, not one person. */
  ingredients: Line[]; steps: string[];
};
/** `shared` is one of the owner's, in someone else's list: they can plan it but not change it. */
export type OwnRecipe = RecipeInput & { id: number; shared?: boolean };

export const LIMITS = { recipes: 200, name: 80, category: 30, servings: 50, ingredients: 40, ingredient: 60, steps: 30, step: 500 };

/** Grams or ml in one of each. Fluid ounces and pints are UK ones. */
const UNITS: Record<Unit, { kind: "g" | "ml" | "item"; size: number }> = {
  g: { kind: "g", size: 1 }, kg: { kind: "g", size: 1000 }, oz: { kind: "g", size: 28.35 }, lb: { kind: "g", size: 453.6 },
  ml: { kind: "ml", size: 1 }, l: { kind: "ml", size: 1000 }, "fl oz": { kind: "ml", size: 28.41 }, pint: { kind: "ml", size: 568.3 },
  tsp: { kind: "ml", size: 5 }, tbsp: { kind: "ml", size: 15 }, cup: { kind: "ml", size: 240 },
  item: { kind: "item", size: 1 }, slice: { kind: "item", size: 1 }, clove: { kind: "item", size: 1 }, tin: { kind: "item", size: 1 }, pack: { kind: "item", size: 1 },
};
export const UNIT_GROUPS: { label: string; units: [Unit, string][] }[] = [
  { label: "Metric", units: [["g", "g"], ["kg", "kg"], ["ml", "ml"], ["l", "litres"]] },
  { label: "Imperial", units: [["oz", "oz"], ["lb", "lb"], ["fl oz", "fl oz"], ["pint", "pints"]] },
  { label: "Spoons and cups", units: [["tsp", "tsp"], ["tbsp", "tbsp"], ["cup", "cups"]] },
  { label: "Count", units: [["item", "whole"], ["slice", "slices"], ["clove", "cloves"], ["tin", "tins"], ["pack", "packs"]] },
];
const UNIT_WORDS: Record<string, Unit> = {};
for (const [unit, words] of Object.entries({
  g: "g gram grams gramme grammes gm gms", kg: "kg kgs kilo kilos kilogram kilograms", oz: "oz ounce ounces", lb: "lb lbs pound pounds",
  ml: "ml mls millilitre millilitres milliliter milliliters", l: "l ltr litre litres liter liters", pint: "pint pints pt",
  tsp: "tsp tsps teaspoon teaspoons", tbsp: "tbsp tbsps tbs tablespoon tablespoons", cup: "cup cups",
  item: "item items whole piece pieces fillet fillets", slice: "slice slices", clove: "clove cloves", tin: "tin tins can cans", pack: "pack packs packet packets",
} satisfies Partial<Record<Unit, string>>)) for (const w of words.split(" ")) UNIT_WORDS[w] = unit as Unit;
for (const w of ["fl oz", "floz", "fluid ounce", "fluid ounces"]) UNIT_WORDS[w] = "fl oz";

/** "Grams" → "g", "" → "item". Undefined when it isn't a unit we know. */
export const parseUnit = (v: unknown): Unit | undefined => {
  const s = String(v ?? "").toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  return s ? (Object.hasOwn(UNIT_WORDS, s) ? UNIT_WORDS[s] : undefined) : "item";
};

const FRACTIONS: Record<string, string> = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3", "⅛": "1/8" };
/** "1½" as "1 1/2". */
export const plainFractions = (s: string) => s.replace(/[½¼¾⅓⅔⅛]/g, (c) => ` ${FRACTIONS[c]}`).trim();
/** 250, "1.5", "1/2", "1 1/2" or "1½" as a number; NaN for anything else. */
export function parseQty(v: unknown): number {
  if (typeof v === "number") return v;
  const m = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(plainFractions(String(v ?? "")));
  if (m) return +(m[1] ?? 0) + +m[2] / +m[3];
  const s = plainFractions(String(v ?? ""));
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}
/** "500g beef mince", "1 1/2 tbsp of oil" or "2 eggs" as a line. Throws a message fit to show. */
export function parseLine(s: string): Line {
  const m = /^(\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+\.?\d*|\.\d+)\s*(.*)$/.exec(plainFractions(s));
  if (!m) throw new UserError(`"${s}" needs an amount first, like "1 tsp ${s}"`);
  const rest = m[2].trim();
  // the longest unit first, so "fl oz" isn't read as something else
  const word = Object.keys(UNIT_WORDS).sort((a, b) => b.length - a.length)
    .find((w) => new RegExp(`^${w.replace(" ", "\\.?\\s*")}\\.?\\s`, "i").test(`${rest} `));
  const name = word ? rest.replace(new RegExp(`^${word.replace(" ", "\\.?\\s*")}\\.?(\\s+of\\s+|\\s+|$)`, "i"), "") : rest;
  return { qty: parseQty(m[1]), unit: word ? UNIT_WORDS[word] : "item", name };
}

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const whole = (v: unknown, max: number) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= max;

/** Checks a recipe from the form, a file or a request. Throws a message fit to show. */
export function checkRecipe(d: unknown): RecipeInput {
  const x = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  const name = titleCase(clean(x.name));
  if (!name) throw new UserError("Give the meal a name");
  if (name.length > LIMITS.name) throw new UserError(`Keep the meal name under ${LIMITS.name} characters`);
  if (!SLOTS.includes(x.slot as Slot)) throw new UserError("Choose breakfast, lunch, dinner or snack");
  if (!whole(x.servings, LIMITS.servings)) throw new UserError(`Servings should be a whole number from 1 to ${LIMITS.servings}`);
  const portion = x.portion ?? null;
  if (portion !== null && !whole(portion, 5000)) throw new UserError("Portion weight should be between 1g and 5kg");
  const mins = x.mins ?? null;
  if (mins !== null && !whole(mins, 1440)) throw new UserError("Minutes should be a whole number from 1 to 1440");

  const category = clean(x.category) ? categoryName(clean(x.category)) : null;
  if (category && category.length > LIMITS.category) throw new UserError(`Keep the category under ${LIMITS.category} characters`);

  const list = (v: unknown, what: string, max: number) => {
    if (!Array.isArray(v) || !v.length) throw new UserError(`Add at least one ${what}`);
    if (v.length > max) throw new UserError(`That's more than ${max} ${what}s`);
    return v as unknown[];
  };
  const ingredients = list(x.ingredients, "ingredient", LIMITS.ingredients).map((v, i): Line => {
    const l = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const ing = clean(l.name);
    if (!ing) throw new UserError(`Ingredient ${i + 1} needs a name`);
    if (ing.length > LIMITS.ingredient) throw new UserError(`Keep ingredient ${i + 1} under ${LIMITS.ingredient} characters`);
    if (typeof l.qty !== "number" || !(l.qty > 0 && l.qty <= 20_000)) throw new UserError(`Check the quantity of ${ing}. Use a number like 250, 1.5 or 1/2`);
    if (typeof l.unit !== "string" || !Object.hasOwn(UNITS, l.unit)) throw new UserError(`Check the unit for ${ing}`);
    return { qty: l.qty, unit: l.unit as Unit, name: ing, ...(whole(l.product, 999_999_999) && { product: l.product as number }) };
  });
  const steps = list(x.steps, "step", LIMITS.steps).map((v, i) => {
    const s = clean(v);
    if (!s) throw new UserError(`Step ${i + 1} is empty`);
    if (s.length > LIMITS.step) throw new UserError(`Keep step ${i + 1} under ${LIMITS.step} characters`);
    return s;
  });
  return { name, slot: x.slot as Slot, servings: x.servings as number, portion: portion as number | null, mins: mins as number | null, category, ingredients, steps };
}

// Only true synonyms: "almond milk" must never count as milk, nor "egg noodles" as noodles.
const SYNONYMS: Record<string, string> = {
  onion: "onion, red onion, red onions, brown onion, brown onions, white onion, white onions", garlic: "garlic clove, garlic cloves, clove garlic, cloves garlic",
  carrot: "carrot", potato: "potato, new potato, new potatoes, baby potatoes, white potatoes", sweetpotato: "sweet potato", cabbage: "white cabbage, green cabbage", banana: "banana", apple: "apple",
  bread: "wholemeal bread, wholemeal toast, brown bread, white bread", wraps: "wholemeal wraps, wrap, tortilla wraps, flour tortillas", milk: "semi-skimmed milk, whole milk, skimmed milk",
  yogurt: "yogurt, yoghurt, natural yoghurt, plain yogurt, plain yoghurt", cheese: "cheese, mature cheddar, cheddar cheese, grated cheddar", eggs: "egg",
  tofu: "tofu", chicken: "chicken thighs, chicken thigh, boneless chicken thigh", mince: "minced turkey", peas: "peas, garden peas", spinach: "spinach",
  corn: "sweetcorn", broccoli: "broccoli", peppers: "sliced peppers", berries: "mixed berries, berries, summer fruits", fish: "white fish, white fish fillets, white fish fillet",
  oats: "oats, rolled oats", rice: "white rice, long grain rice, basmati, basmati rice, brown rice, wholegrain rice", pasta: "wholemeal pasta, wholewheat pasta, penne, fusilli, macaroni", noodles: "wholemeal noodles, wholewheat noodles",
  lentils: "red lentils, lentils", chickpeas: "chickpeas, canned chickpeas", kidney: "kidney beans, canned kidney beans",
  tomatoes: "chopped tomatoes, tinned tomatoes, canned tomatoes, canned chopped tomatoes", coconut: "light coconut milk", tuna: "tuna, canned tuna",
  sardines: "tinned sardines", stock: "stock cube, stock cubes, vegetable stock cube", soy: "soya sauce", oil: "sunflower oil, cooking oil, oil",
  springonion: "spring onion, salad onions", freshpeppers: "red pepper, red peppers, yellow pepper, green pepper",
  cherrytomatoes: "cherry tomato", salad: "mixed salad leaves, mixed salad", freshspinach: "spinach leaves, baby spinach", courgette: "courgette", aubergine: "aubergines",
  mushrooms: "mushroom", squash: "squash", leek: "leek", parsnip: "parsnip", avocado: "avocado", lemon: "lemon", lime: "lime", pear: "pear", orange: "orange",
  satsuma: "satsuma", kiwi: "kiwi, kiwi fruit", plum: "plum", mango: "mangoes, mangos", peach: "peach, peaches, nectarine, nectarines", pitta: "pitta, pitta bread, pitta breads, wholemeal pittas, wholemeal pitta, wholemeal pitta bread, wholemeal pitta breads",
  chickenbreast: "chicken breast, chicken breast fillets, chicken breast fillet", salmon: "salmon, salmon fillet", cod: "cod, cod fillet", trout: "trout, trout fillet",
  haddock: "smoked haddock", prawns: "king prawns, cooked king prawns", pork: "pork fillet", greekyogurt: "fat free greek yogurt, fat free greek yoghurt", feta: "feta cheese",
  blackbeans: "black beans", whitebeans: "cannellini beans, butter beans", greenlentils: "tinned green lentils",
  tomatopuree: "tomato puree, tomato paste", honey: "clear honey, runny honey", dijon: "dijon", sesameoil: "sesame oil", vinegar: "balsamic vinegar, red wine vinegar, white wine vinegar",
  cinnamon: "cinnamon", turmeric: "turmeric", chilli: "chilli powder, chilli flakes, dried chilli flakes", sesameseeds: "sesame seed", tenderstem: "tenderstem",
  tomato: "tomato, vine tomatoes, salad tomatoes", mozzarella: "reduced-fat mozzarella", couscous: "wholewheat couscous", mince15: "minced beef", beefmince: "lean beef mince, lean minced beef",
  wholegreek: "greek yoghurt, greek style yogurt, greek style yoghurt", butter: "salted butter, unsalted butter", cremefraiche: "creme fraiche", parmesan: "parmesan, parmesan cheese, grana padano, parmigiano reggiano",
  bacon: "bacon rashers, back bacon, smoked bacon", sausages: "sausages, sausage, pork sausage", porkchops: "pork chops, pork chop, pork loin steaks",
  chickendrumsticks: "chicken drumsticks, chicken drumstick, chicken legs", dicedbeef: "stewing beef, braising steak, stewing steak", lambsteak: "lamb steaks, lamb chops", lamblegjoint: "leg of lamb",
  sugar: "caster sugar, granulated sugar, white sugar, brown sugar", flour: "flour, white flour", breadflour: "strong flour, strong white flour, strong white bread flour", blackpepper: "black pepper",
  garlicgranules: "garlic powder", oniongranules: "onion powder", oliveoil: "extra virgin olive oil", lasagne: "lasagne", paella: "risotto rice, arborio rice, paella rice", freshchilli: "fresh chilli, red chilli, red chillies, green chilli, green chillies, chillies",
  ketchup: "ketchup", mayo: "mayo", spaghetti: "linguine", chickenstock: "chicken stock cube", beefstock: "beef stock cube", garlicpuree: "garlic puree, garlic paste", sprouts: "sprouts", shallots: "shallot", freshbroccoli: "broccoli florets",
  bicarb: "bicarbonate of soda, baking soda", coffee: "coffee", cornflakes: "cornflakes", naan: "naan, naan bread", bagels: "bagel", chips: "oven chips", coconutmilkfull: "tinned coconut milk", almonddrink: "almond milk", mixednuts: "nuts",
  paprika: "paprika", herbs: "mixed herbs", cumin: "cumin", soyadrink: "soya milk, soy milk", ricedrink: "rice milk", oatdrink: "oat milk",
};
const key = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/-/g, " ").replace(/\b(large|medium|small)\b/g, "").replace(/\s+/g, " ").trim();
const KNOWN = new Map(Object.values(INGREDIENTS).map((i) => [key(i.name), i.id]));
for (const [id, names] of Object.entries(SYNONYMS)) for (const n of names.split(",")) KNOWN.set(key(n), id);
const exact = (s: string) => s.toLowerCase().replace(/[-\s]+/g, " ").trim();
/** Stricter than key(): "burgers" must not count as an added item called "Burgers (gluten-free)". */
export const sameItem = (a: string, b: string) => exact(a) === exact(b);
/** The id of one of our ingredients, or of an added item, if that's what this name is. Ours come first. */
export const knownId = (name: string, items: Items) => KNOWN.get(key(name)) ?? Object.values(items).find((i) => !i.of && sameItem(i.name, name))?.id;

/** Grams in one of something. One of a weighed food that isn't listed counts as a whole pack. */
const EACH: Record<string, number> = {
  onion: 150, garlic: 4, carrot: 80, tomato: 85, shallots: 30, freshchilli: 12, sausages: 57, bacon: 30, porkchops: 175, lambsteak: 100, chickendrumsticks: 120, chickenwings: 80, bagels: 90, naan: 130, freshbroccoli: 350, sprouts: 15, grapefruit: 300, chickenstock: 6, beefstock: 6,
  potato: 180, sweetpotato: 200, banana: 120, apple: 150, bread: 40, wraps: 60, eggs: 55, chicken: 100, fish: 130,
  broccoli: 350, stock: 10, gfbread: 35, gfveganbread: 35, corntortillas: 40,
  springonion: 15, freshpeppers: 150, cherrytomatoes: 12, courgette: 200, mushrooms: 18, leek: 170, parsnip: 120, avocado: 140,
  lemon: 30, lime: 30, pear: 150, orange: 150, satsuma: 80, kiwi: 70, plum: 60, peach: 130, celery: 40, radish: 12, rye: 50, pitta: 60, gfpitta: 60,
  bagelthins: 45, wheatbiscuits: 19, oatcakes: 10, ricecakes: 7.5, chickenbreast: 150, turkeysteak: 100, beefsteak: 150, salmon: 120, trout: 120, cod: 140,
  haddock: 140, prawns: 8, dates: 8, apricots: 8,
};
/** Grams in one of an ingredient's unit, counting 1ml as 1g. Null when we don't know. */
export function gramsEach(id: string, items: Items): number | null {
  const { unit } = ingredient(id, items);
  const base = baseId(id, items);
  return unit === "g" || unit === "ml" ? 1 : EACH[base] ?? items[base]?.each ?? null;
}
/** Everything one of our foods or an added item goes by. */
export const foodNames = (id: string, items: Items) => [ingredient(id, items).name, ...(SYNONYMS[id]?.split(", ") ?? [])];
/** Grams in one ml, for spoons and cups. Solids not listed are about 0.6. */
const DENSITY: Record<string, number> = {
  oats: 0.4, gfoats: 0.4, rice: 0.8, lentils: 0.8, pb: 1.05, yogurt: 1, lfyogurt: 1, soyayogurt: 1, coconutyogurt: 1, tomatoes: 1, beans: 1,
  cheese: 0.45, lfcheese: 0.45, dfcheese: 0.45, curry: 0.45, paprika: 0.45, cumin: 0.45, herbs: 0.2, garlic: 1,
  greekyogurt: 1, skyr: 1, softcheese: 1, dfsoftcheese: 1, cottagecheese: 1, ricotta: 1, hummus: 1, tomatopuree: 1, passata: 1, harissa: 1, gochujang: 1.2,
  sriracha: 1.1, thaipaste: 1, pesto: 1, dfpesto: 1, miso: 1.2, honey: 1.4, maple: 1.3, dijon: 1, almondbutter: 1.05, tahini: 1.05,
  wholegreek: 1, doublecream: 1, butter: 0.95, spreadable: 0.95, dfspread: 0.95, flour: 0.55, selfraising: 0.55, breadflour: 0.55, cornflour: 0.55, sugar: 0.85, icingsugar: 0.5, bakingpowder: 0.8, bicarb: 0.95, salt: 1.2,
  blackpepper: 0.45, peppercorns: 0.5, garlicgranules: 0.6, oniongranules: 0.5, garlicpuree: 1, mayo: 0.95, ketchup: 1.1, jam: 1.3, currypaste: 1, pastasauce: 1, cranberrysauce: 1.1, mintsauce: 1, applesauce: 1, gravy: 0.6,
  parmesan: 0.4, redleicester: 0.45, mascarpone: 1, cornflakes: 0.12, muesli: 0.4, groundalmonds: 0.4, paella: 0.8, coffee: 0.25, stuffing: 0.4,
  quinoa: 0.75, barley: 0.8, bulgur: 0.75, couscous: 0.75, popcorn: 0.8, chilli: 0.45, cinnamon: 0.45, coriander: 0.4, turmeric: 0.5, cocoa: 0.45, freshherbs: 0.2,
  ginger: 1, salad: 0.1, rocket: 0.1, freshspinach: 0.12, kale: 0.15,
};

/** The exact product a line asks for, while that's still in the catalogue as this food. */
function picked(line: Line, id: string | undefined, items: Items): Item | undefined {
  const pick = line.product ? items[productId(line.product)] : undefined;
  return pick && pick.of === id ? pick : undefined;
}
/** What a line uses of one of our ingredients (in that one's unit), or of a custom one. */
function use(line: Line, items: Items): [id: string, qty: number] {
  const { kind, size } = UNITS[line.unit];
  const n = line.qty * size;
  const id = knownId(line.name, items);
  if (!id) return [customId(kind, line.name), n];
  const { unit, pack } = ingredient(id, items);
  const each = EACH[id] ?? items[id]?.each;
  if (line.unit === "tin" || line.unit === "pack") return [id, n * (picked(line, id, items)?.pack ?? pack)];
  if (unit === "ml") return [id, kind === "item" ? n * pack : n];
  const grams = kind === "item" ? n * (each ?? pack) : kind === "ml" ? n * (DENSITY[id] ?? 0.6) : n;
  return [id, unit === "g" ? grams : kind === "item" ? n : grams / (each ?? 1)];
}

export const ownId = (id: number) => `own-${id}`;
/** The planner's version of someone's own recipe: amounts for one person. */
export function toRecipe(x: OwnRecipe, items: Items): Recipe {
  const uses: Recipe["uses"] = {};
  const lines = x.ingredients.map((l) => {
    const [food, q] = use(l, items);
    const pick = picked(l, food, items);
    const id = pick?.id ?? food;
    uses[id] = (uses[id] ?? 0) + q / x.servings;
    return { id, food, name: pick?.name ?? l.name, unit: l.unit, qty: l.qty / x.servings, q: q / x.servings };
  });
  return { id: ownId(x.id), name: x.name, slot: x.slot, mins: x.mins ?? undefined, uses, steps: x.steps, own: !x.shared, shared: x.shared, category: x.category ?? undefined, portion: x.portion ?? undefined, lines };
}

/** The owner's own `prices` that others may see: only those of custom ingredients in the recipes the owner shares now. */
export function sharedPrices(own: OwnRecipe[], prices: Record<string, number>, items: Items): Record<string, BasePrice> {
  const used = new Set(own.filter((x) => x.shared).flatMap((x) => customIn(toRecipe(x, items))));
  return Object.fromEntries(Object.entries(prices).filter(([id]) => used.has(id))
    .map(([id, price]) => [id, { price, source: "manual", shop: null, product: null, pricedOn: "" }]));
}

/** So much of a food, in its own unit, as a line of a recipe. */
function lineOf(id: string, q: number, items: Items): Line {
  const { unit, name } = ingredient(id, items);
  // nobody weighs out 183.3g
  const qty = (unit === "g" || unit === "ml") && q >= 20 ? Math.round(q) : q;
  return { qty, unit: unit === "g" || unit === "ml" ? unit : unit === "slices" ? "slice" : unit === "cloves" ? "clove" : "item", name };
}
/** A recipe from someone's menu, with everything they changed in it, as the start of a new one of their own. */
export function copyRecipe(x: Recipe, items: Items, servings: number): RecipeInput {
  const lines = x.lines?.filter((l) => l.id).map((l): Line => {
    if (l.from !== undefined) return lineOf(l.id, l.q * servings, items);
    const product = items[l.id]?.of ? Number(l.id.slice(productId(0).length - 1)) : undefined;
    return { qty: l.qty * servings, unit: l.unit, name: product ? ingredient(l.food ?? l.id, items).name : l.name, ...(product && { product }) };
  });
  const all = lines ? [...lines, ...(x.added ?? []).map((a) => lineOf(a.id, a.q * servings, items))] : Object.entries(x.uses).map(([id, q]) => lineOf(id, q * servings, items));
  const extra = x.added?.length === 1 && !/ with /i.test(x.name) ? `${x.name} With ${ingredient(x.added[0].id, items).name}` : "";
  const name = titleCase(extra && extra.length <= LIMITS.name ? extra : `My ${x.name}`).slice(0, LIMITS.name);
  // the portion's weight was for the ingredients it had before
  return { name, slot: x.slot, servings, portion: null, mins: x.mins ?? null, category: categoryOf(x), ingredients: all, steps: x.steps };
}

const num = (n: number) => String(+n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0));
/** "8 oz (227g)", "500g (1.1 lb)", "2 tbsp", "3": the amount as typed, with the other system after it. */
export function showQty(qty: number, unit: Unit): string {
  const { kind, size } = UNITS[unit];
  const n = qty * size;
  const word = unit === "l" ? "litre" : unit;
  const plural = qty > 1 && ["litre", "pint", "cup", "slice", "clove", "tin", "pack"].includes(word) ? "s" : "";
  const shown = unit === "item" ? num(qty) : `${num(qty)}${["g", "kg", "ml"].includes(unit) ? "" : " "}${word}${plural}`;
  if (unit === "oz" || unit === "lb") return `${shown} (${num(Math.round(n))}g)`;
  if (unit === "fl oz" || unit === "pint" || unit === "cup") return `${shown} (${num(Math.round(n))}ml)`;
  if (kind === "g" && n >= 10) return `${shown} (${n < 450 ? `${+(n / 28.35).toFixed(1)} oz` : `${+(n / 453.6).toFixed(1)} lb`})`;
  if ((unit === "ml" || unit === "l") && n >= 25) return `${shown} (${n < 568 ? `${+(n / 28.41).toFixed(1)} fl oz` : `${+(n / 568.3).toFixed(1)} pints`})`;
  return shown;
}

/** "350g", "12 oz" or 350 (grams) as whole grams; null when empty, NaN when it isn't a weight. */
export function parseWeight(v: unknown): number | null {
  const s = plainFractions(String(v ?? ""));
  if (!s) return null;
  const m = /^([\d./\s]*\d)\s*([a-z.]*)$/i.exec(s);
  const unit = m && (m[2] ? parseUnit(m[2]) : "g");
  return m && unit && UNITS[unit].kind === "g" ? Math.round(parseQty(m[1]) * UNITS[unit].size) : NaN;
}
/** An optional whole number: null when empty, NaN when it isn't a number. */
export const parseCount = (v: unknown) => (String(v ?? "").trim() ? parseQty(v) : null);
