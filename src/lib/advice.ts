// The Meals page's suggestions: cheaper swaps, cupboard checks, leftovers, daily food and cooking double. All sums, no server imports.
import { type Items, type Menu, type Pricing, type Recipe, type ShopItem, type Slot, INGREDIENTS, isCustom, ingredient, noNutrition, nutrition, packPrice, planPool, MAIN_SLOTS, shoppingList, shopTotal, unpriced } from "./food";
import { addDays, type Meal, monthOf, weekDays, weekMonths } from "./plan";

/** One planned week, with everything the sums need. `stock` is food at home already (the `stock` table). `size` and `kcal` are the average person's (lib/eaters.ts). */
export type PlannedWeek = {
  week: string; today: string; meals: Meal[]; menu: Menu; people: number; size: number; kcal: number; pricing: Pricing; stock: Record<string, number>; have: Set<string>;
};
const listFor = (w: PlannedWeek, meals = w.meals) => shoppingList(w.menu, meals.map((m) => m.recipeId), w.people * w.size, w.pricing, w.stock);
const totalFor = (w: PlannedWeek, meals = w.meals) => shopTotal(listFor(w, meals), w.have);
const eatenOn = (w: PlannedWeek, meals: Meal[], date: string) => meals.filter((m) => m.date === date).flatMap((m) => w.menu.get(m.recipeId) ?? []);
const known = (x: Recipe | undefined, items: Items) => !!x && noNutrition(x, items).length === 0;

/** What a change does to one day, or null when it would leave people noticeably less well fed. */
function dayChange(w: PlannedWeek, before: Meal[], after: Meal[], date: string) {
  const a = nutrition(eatenOn(w, before, date), w.pricing.items, w.size);
  const b = nutrition(eatenOn(w, after, date), w.pricing.items, w.size);
  if (b.kcal < a.kcal - 50 || b.portions < Math.min(5, a.portions) || b.protein < Math.min(50, a.protein)) return null;
  return { kcal: b.kcal - a.kcal, protein: b.protein - a.protein, portions: b.portions - a.portions };
}
export type DayChange = NonNullable<ReturnType<typeof dayChange>>;

export type Swap = { date: string; slot: Slot; from: Recipe; to: Recipe; /** off the shop if it's the only swap made */ save: number; change: DayChange };
/** Up to three swaps that take the most off the whole shop, stopping once it fits `max` (0 is no budget). `save` is for all of them. */
export function cheaperSwaps(w: PlannedWeek, max: number): { swaps: Swap[]; save: number } {
  const start = totalFor(w);
  const doubled = batches(w.meals, w.menu);
  let meals = w.meals;
  let total = start;
  const swaps: Swap[] = [];
  while (swaps.length < 3 && (!max || total > max)) {
    let best: { total: number; meals: Meal[]; swap: Swap } | null = null;
    for (const m of meals) {
      const from = w.menu.get(m.recipeId);
      if (m.slot === "snack" || m.date < w.today || !from || !known(from, w.pricing.items) || doubled.has(mealKey(m))) continue;
      if (swaps.some((s) => s.date === m.date && s.slot === m.slot)) continue;
      const swapIn = (list: Meal[], to: Recipe) => list.map((o) => (mealKey(o) === mealKey(m) ? { ...o, recipeId: to.id } : o));
      for (const to of planPool(m.slot, w.menu, w.pricing)) {
        if (to.id === from.id || !known(to, w.pricing.items) || meals.filter((o) => o.recipeId === to.id).length >= 3) continue;
        const next = swapIn(meals, to);
        const nextTotal = totalFor(w, next);
        if (nextTotal >= (best?.total ?? total)) continue;
        const change = dayChange(w, meals, next, m.date);
        const save = start - totalFor(w, swapIn(w.meals, to));
        if (change && save > 0) best = { total: nextTotal, meals: next, swap: { date: m.date, slot: m.slot, from, to, save, change } };
      }
    }
    if (!best) break;
    swaps.push(best.swap);
    ({ total, meals } = best);
  }
  return { swaps, save: start - total };
}

/** Meals to suggest first for one slot: about as filling as what's there, not on this week's plan already, and adding least to the shop. `change` is what that does to the shop's total. */
export function bestPicks(w: PlannedWeek, at: { date: string; slot: Slot }): { recipe: Recipe; change: number }[] {
  const now = w.meals.find((m) => mealKey(m) === mealKey(at));
  const from = now && w.menu.get(now.recipeId);
  const rest = w.meals.filter((m) => m !== now);
  const total = totalFor(w);
  // a meal they like is worth paying a bit more for
  const bonus = (x: Recipe) => (x.rating === "love" ? 100 : x.rating === "like" ? 50 : 0);
  return planPool(at.slot, w.menu, w.pricing)
    .filter((x) => known(x, w.pricing.items) && !w.meals.some((m) => m.recipeId === x.id))
    .map((recipe) => ({ recipe, after: [...rest, { ...at, recipeId: recipe.id }] }))
    .filter(({ after }) => !known(from, w.pricing.items) || dayChange(w, w.meals, after, at.date))
    .map(({ recipe, after }) => ({ recipe, change: totalFor(w, after) - total }))
    .sort((a, b) => a.change - bonus(a.recipe) - (b.change - bonus(b.recipe)) || a.recipe.name.localeCompare(b.recipe.name)).slice(0, 3);
}

/** Cupboard food the week uses less than half of what it buys: people often have some already. Dearest first. */
export const cupboardChecks = (w: PlannedWeek): ShopItem[] =>
  listFor(w).filter((i) => i.ing.aisle === "Cupboard" && i.packs > 0 && i.need - i.stock < i.packs * i.ing.pack * 0.45)
    .sort((a, b) => b.cost - a.cost || a.ing.name.localeCompare(b.ing.name)).slice(0, 8);

export type Keep = "keeps" | "freeze" | "soon";
const FREEZE = new Set(["bread", "wraps", "gfbread", "gfveganbread", "corntortillas", "chicken", "mince", "tofu", "chickpeas", "kidney", "beans", "tomatoes", "coconut",
  "rye", "pitta", "gfpitta", "bagelthins", "chickenbreast", "turkeysteak", "beefmince", "beefsteak", "pork", "salmon", "trout", "cod", "haddock", "tempeh",
  "blackbeans", "whitebeans", "greenlentils", "puylentils", "passata", "freshherbs",
  "butter", "bacon", "sausages", "gammon", "porkchops", "dicedpork", "porkjoint", "wholechicken", "chickendrumsticks", "chickenwings", "cookedchicken", "dicedbeef", "mince15", "lamblegjoint",
  "lambsteak", "lambmince", "dicedlamb", "doublecream", "redleicester", "paneer", "naan", "bagels", "blackeyebeans", "tinnedcorn", "tinnedpeas", "pastasauce", "currypaste", "coconutmilkfull", "garlicpuree"]);
const SOON = new Set(["banana", "oatdrink", "soyadrink", "ricedrink", "tuna", "sardines",
  "springonion", "freshpeppers", "cherrytomatoes", "cucumber", "salad", "rocket", "freshspinach", "kale", "courgette", "aubergine", "mushrooms", "tenderstem",
  "cauliflower", "greenbeans", "asparagus", "beetroot", "pakchoi", "beansprouts", "sugarsnaps", "fennel", "radish", "avocado", "pear", "strawberries",
  "blueberries", "raspberries", "grapes", "mango", "plum", "melon", "peach", "olives", "pesto", "dfpesto",
  "tomato", "lettuce", "sprouts", "freshbroccoli", "mangetout", "freshchilli", "almonddrink", "sardinesoil", "tinnedmackerel", "tinnedpotato", "tinnedcarrot", "cranberrysauce", "applesauce"]);
const KEEPS_CHILLED = new Set(["cheese", "lfcheese", "dfcheese", "hardcheese", "eggs", "parmesan", "spreadable", "dfspread"]);
/**
 * Whether what's left of an opened pack lasts until next week: as it is, only if it's frozen, or not at all. New tins and drinks
 * need adding to the lists above, because anything else from the cupboard counts as keeping.
 */
export function keeping(food: { id: string; name: string; aisle: string; of?: string }): Keep {
  // an exact product keeps as well as the food it is
  const ing = { ...food, id: food.of ?? food.id };
  if (FREEZE.has(ing.id)) return "freeze";
  if (SOON.has(ing.id)) return "soon";
  if (ing.aisle === "Freezer" || KEEPS_CHILLED.has(ing.id)) return "keeps";
  const ours = Object.hasOwn(INGREDIENTS, ing.id);
  if (ing.aisle === "Fruit and veg") return ours ? "keeps" : "soon";
  // the owner's items: we don't know what's a tin or a carton, beyond the name
  return ing.aisle === "Cupboard" && (ours || !/\b(tin|tins|tinned|can|cans|canned|drink|milk|juice)\b/i.test(ing.name)) ? "keeps" : "soon";
}

export type Leftover = { ing: ShopItem["ing"]; qty: number; /** at this week's prices */ worth: number; keep: Keep };
/** What's still in the packs after the week's meals. Leaves out food marked as already at home: we don't know how much there is. */
export function leftovers(w: PlannedWeek): Leftover[] {
  const used = listFor(w).filter((i) => !w.have.has(i.ing.id) && !(isCustom(i.ing.id) && i.ing.unit !== ""));
  const rest = Object.keys(w.stock).filter((id) => !used.some((i) => i.ing.id === id) && !w.have.has(id));
  return [
    ...used.map((i) => ({ ing: i.ing, qty: i.stock + i.packs * i.ing.pack - i.need, each: i.each })),
    // brought from last week and not touched
    ...rest.flatMap((id) => {
      const ing: ShopItem["ing"] | undefined = ingredient(id, w.pricing.items);
      return ing ? [{ ing, qty: w.stock[id], each: packPrice(id, w.pricing) }] : [];
    }),
  ].filter((l) => l.qty > l.ing.pack * 0.02)
    .map(({ ing, qty, each }) => ({ ing, qty, worth: Math.round((qty / ing.pack) * each), keep: keeping(ing) }))
    .sort((a, b) => b.worth - a.worth);
}
/** What some food is worth at today's prices. */
export const stockWorth = (stock: Record<string, number>, p: Pricing) =>
  Object.entries(stock).reduce((sum, [id, qty]) => {
    const ing = ingredient(id, p.items);
    return ing ? sum + Math.round((qty / ing.pack) * packPrice(id, p)) : sum;
  }, 0);

/** How this week's shop splits between food that gets eaten and food left in the packs it bought. */
export function whereItGoes(w: PlannedWeek) {
  const bought = listFor(w).filter((i) => !w.have.has(i.ing.id) && i.packs > 0);
  const total = bought.reduce((sum, i) => sum + i.cost, 0);
  const eaten = bought.reduce((sum, i) => sum + Math.round(((i.need - i.stock) / i.ing.pack) * i.each), 0);
  return { total, eaten: Math.min(eaten, total), left: Math.max(0, total - eaten) };
}

/**
 * The planned shop by month, for a week that runs from one into the next. Each pack is split by how much of it the meals on each side use,
 * so the parts add up to the whole shop.
 */
export function shopByMonth(w: PlannedWeek): Record<string, number> {
  const bought = listFor(w).filter((i) => !w.have.has(i.ing.id));
  const total = bought.reduce((sum, i) => sum + i.cost, 0);
  const [first, second] = weekMonths(w.week);
  if (!second) return { [first.month]: total };
  const need: Record<string, number> = {};
  for (const m of w.meals.filter((x) => monthOf(x.date) === first.month)) {
    for (const [id, q] of Object.entries(w.menu.get(m.recipeId)?.uses ?? {})) need[id] = (need[id] ?? 0) + q * w.people * w.size;
  }
  const part = Math.round(bought.reduce((sum, i) => sum + (i.cost * (need[i.ing.id] ?? 0)) / i.need, 0));
  return { [first.month]: part, [second.month]: total - part };
}

/** How far a day can be from the calorie goal and still count as on target. */
export const NEAR = 150;
export type DayFood = {
  date: string; kcal: number; portions: number; protein: number; planned: number;
  /** Some of the day's food has no nutrition, so the figures are too low. */
  partial: boolean;
  /** A snack that helps, and what it adds to the shop for everyone. */
  snack?: { recipe: Recipe; adds: number };
};
/** Each day against a rough guide, with the snack that adds least to the shop for days that fall short. */
export function dailyFood(w: PlannedWeek): DayFood[] {
  const base = totalFor(w);
  const times = new Map<string, number>();
  const bump = (id: string) => times.set(id, (times.get(id) ?? 0) + 1);
  w.meals.filter((m) => m.slot === "snack").forEach((m) => bump(m.recipeId));
  const pool = planPool("snack", w.menu, w.pricing).filter((x) => known(x, w.pricing.items)).map((recipe) => ({
    recipe, n: nutrition([recipe], w.pricing.items, w.size),
    adds: Math.max(0, totalFor(w, [...w.meals, { date: w.week, slot: "snack", recipeId: recipe.id }]) - base),
  }));
  return weekDays(w.week).map((date) => {
    const eaten = eatenOn(w, w.meals, date);
    const n = nutrition(eaten, w.pricing.items, w.size);
    const planned = eaten.filter((x) => x.slot !== "snack").length;
    const partial = eaten.some((x) => !known(x, w.pricing.items));
    const day: DayFood = { date, ...n, planned, partial };
    const short = n.kcal < w.kcal - NEAR || n.portions < 5;
    if (!short || partial || planned < MAIN_SLOTS.length || date < w.today || eaten.some((x) => x.slot === "snack")) return day;
    const fits = pool.filter((s) => (times.get(s.recipe.id) ?? 0) < 3 && (n.kcal >= w.kcal - NEAR || s.n.kcal >= 120));
    // fruit and veg first when the day is short of it, then what costs least to add, then what fills most
    fits.sort((a, b) => (n.portions < 5 ? Number(b.n.portions > 0) - Number(a.n.portions > 0) : 0) || a.adds - b.adds || b.n.kcal - a.n.kcal);
    if (fits[0]) {
      bump(fits[0].recipe.id);
      day.snack = { recipe: fits[0].recipe, adds: fits[0].adds };
    }
    return day;
  });
}

export const mealKey = (m: { date: string; slot: Slot }) => `${m.date} ${m.slot}`;
const RICE = new Set(["rice", "paella"]);
const hasRice = (x: Recipe) => Object.keys(x.uses).some((id) => RICE.has(id) || (!Object.hasOwn(INGREDIENTS, id) && /\brice\b/i.test(id)))
  || !!x.lines?.some((l) => RICE.has(l.food ?? l.id) || /\brice\b/i.test(l.name));
/** Days cooked food keeps in the fridge: rice only until the next day. */
export const keepsDays = (x: Recipe) => (hasRice(x) ? 1 : 2);
const daysApart = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/** For each meal in a double batch: the days it's cooked for (`feeds`), or the day it was cooked (`from`). */
export type Batch = { feeds: string[]; from?: undefined } | { from: string; feeds?: undefined };
/** Works out the double batches from the meals marked as leftovers. One whose cooked meal has gone counts as cooked fresh. */
export function batches(meals: Meal[], menu: Menu): Map<string, Batch> {
  const out = new Map<string, Batch>();
  for (const m of meals.filter((x) => x.leftover).sort((a, b) => a.date.localeCompare(b.date))) {
    const x = menu.get(m.recipeId);
    const cook = x && meals.filter((o) => !o.leftover && o.slot === m.slot && o.recipeId === m.recipeId && o.date < m.date && daysApart(o.date, m.date) <= keepsDays(x))
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!cook) continue;
    out.set(mealKey(m), { from: cook.date });
    out.set(mealKey(cook), { feeds: [...(out.get(mealKey(cook))?.feeds ?? []), m.date] });
  }
  return out;
}

/** Built-in meals that keep and reheat well. People's own count when they take a while to cook. */
const REHEATS = new Set(["lentil-soup", "bean-rice-bowl", "minestrone", "carrot-rice-soup", "dal", "chickpea-curry", "bean-chilli", "lentil-bolognese",
  "peanut-stew", "roots-traybake", "frittata", "broccoli-pasta", "chicken-traybake", "chicken-rice", "cottage-pie", "tuna-pasta",
  "lentil-carrot-cumin-soup", "curried-parsnip-butter-bean", "moroccan-chickpea-couscous", "pea-mint-feta-soup",
  "turkey-chilli-soup", "broccoli-cheddar-soup-toast", "chicken-lentil-spinach-curry", "turkey-bolognese-wholewheat-pasta",
  "mushroom-leek-barley-risotto", "red-lentil-squash-dhal", "stuffed-peppers-quinoa-black", "beef-bean-cottage-pie", "chickpea-spinach-sweet-potato",
  "tuscan-bean-kale-stew", "aubergine-chickpea-tagine-couscous", "chicken-vegetable-stew-butter", "turkey-meatballs-tomato-sauce",
  "cauliflower-pea-chickpea-curry", "fish-pie-leek-potato", "ratatouille-white-beans-mozzarella", "lemon-chicken-orzo-style",
  "beef-bolognese", "beef-chilli-con-carne", "beef-stew-dumplings", "beef-lasagne", "beef-keema-naan", "chicken-tikka-masala", "chicken-leek-pie", "sausage-bean-casserole", "pea-gammon-soup",
  "shepherds-pie", "lamb-apricot-tagine", "lamb-spinach-curry", "irish-lamb-stew", "lamb-moussaka"]);
const reheats = (x: Recipe) => (x.lines ? (x.mins ?? 0) >= 20 : REHEATS.has(x.id));

export type Double = { recipe: Recipe; slot: Slot; cook: string; eat: string; /** what it takes the place of, when it isn't there already */ instead?: Recipe; mins: number; save: number };
/** Up to three meals worth cooking double: ones already planned twice, then ones that could do the next day too for no more money. */
export function cookDouble(w: PlannedWeek): Double[] {
  const taken = batches(w.meals, w.menu);
  const free = w.meals.filter((m) => m.slot !== "snack" && m.slot !== "breakfast" && !taken.has(mealKey(m)));
  const total = totalFor(w);
  const all: Double[] = [];
  for (const m of free) {
    const recipe = w.menu.get(m.recipeId);
    if (!recipe || !reheats(recipe) || m.date < w.today) continue;
    const again = free.find((o) => o.slot === m.slot && o.recipeId === m.recipeId && o.date > m.date && daysApart(m.date, o.date) <= keepsDays(recipe));
    if (again) {
      all.push({ recipe, slot: m.slot, cook: m.date, eat: again.date, mins: recipe.mins ?? 0, save: 0 });
      continue;
    }
    const next = free.find((o) => o.slot === m.slot && o.date === addDays(m.date, 1));
    const instead = next && w.menu.get(next.recipeId);
    if (!next || !instead || recipe.rating === "no" || recipe.unchecked || !known(recipe, w.pricing.items) || !known(instead, w.pricing.items) || unpriced(Object.keys(recipe.uses), w.pricing).length) continue;
    const after = w.meals.map((o) => (o === next ? { ...o, recipeId: recipe.id } : o));
    const save = total - totalFor(w, after);
    if (save >= 0 && dayChange(w, w.meals, after, next.date)) all.push({ recipe, slot: m.slot, cook: m.date, eat: next.date, instead, mins: instead.mins ?? 0, save });
  }
  all.sort((a, b) => Number(!!a.instead) - Number(!!b.instead) || b.save - a.save || b.mins - a.mins);
  const used = new Set<string>();
  return all.filter((d) => {
    const keys = [`${d.cook} ${d.slot}`, `${d.eat} ${d.slot}`];
    if (keys.some((k) => used.has(k)) || used.has(d.recipe.id)) return false;
    [...keys, d.recipe.id].forEach((k) => used.add(k));
    return true;
  }).slice(0, 3);
}
