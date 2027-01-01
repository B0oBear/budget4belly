// What people have at home (the `kitchen` table): food, cleaning things and so on. What's running low or going off, what it means for their meals,
// and what the log of top-ups and waste (`kitchen_log`) says. Only sums here.
import { baseId, ingredient, INGREDIENTS, isCustom, type Ingredient, type Items, type Menu, packPrice, plannable, type Pricing, type Recipe } from "./food";
import { addDays, isDate, type Lot, type Meal } from "./plan";
import { UserError } from "./userError";

export const PLACES = ["Fridge", "Freezer", "Cupboard", "Cleaning", "Bathroom", "Other"] as const;
export type Place = (typeof PLACES)[number];
export type KeptInput = {
  name: string;
  /** The food it is: one of ours, the owner's, or a custom ingredient from a recipe. Null for things we don't know, which plans can't use. */
  item: string | null;
  place: Place;
  /** In the food's own unit, or just how many. */
  qty: number;
  /** Remind them once there's this much or less. */
  low: number | null;
  /** Remind them this many days after `since`, for things nobody counts. */
  lasts: number | null;
  /** The last day to eat it. Plans only use it in meals by then, and not at all afterwards. */
  useBy: string | null;
  /** What topping it up costs, in pence or cents. Only for things that aren't food, which have prices of their own. */
  price: number | null;
};
export type Kept = KeptInput & {
  id: number;
  /** The day it was last topped up, or they said there was enough. */
  since: string;
  /** The day they last said how much there is. Meals from before then are already off the amount, whether or not they said they cooked them. */
  counted: string;
  /** Suggest when to be reminded. Off once they've said no. */
  hints: boolean;
};
/** What cooking a meal took from one row of the kitchen. */
export type Taken = { id: number; item: string; qty: number };
export type EventKind = "topped" | "wasted";
export type KitchenEvent = { id: number; date: string; kind: EventKind; name: string; item: string | null; qty: number; /** in pence or cents, when we know what it cost */ worth: number | null };
export const LOG_YEARS = 2;

/** Things most homes have that aren't food. */
export const HOUSEHOLD: [string, Place][] = [
  ["Toilet roll", "Bathroom"], ["Toothpaste", "Bathroom"], ["Shampoo", "Bathroom"], ["Hand soap", "Bathroom"], ["Washing-up liquid", "Cleaning"],
  ["Laundry detergent", "Cleaning"], ["Bin bags", "Cleaning"], ["Kitchen roll", "Cleaning"], ["Cleaning spray", "Cleaning"],
];

export const MAX_QTY = 100_000, MAX_LASTS = 365;
const whole = (v: unknown, min: number, max: number) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
export const checkPlace = (v: unknown): Place => {
  if (!PLACES.includes(v as Place)) throw new UserError("Choose where you keep it");
  return v as Place;
};
export const checkLasts = (v: unknown): number | null => {
  if (v !== null && !whole(v, 1, MAX_LASTS)) throw new UserError("Check how long it lasts");
  return v as number | null;
};
export function checkKept(d: unknown): KeptInput {
  const x = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  const name = typeof x.name === "string" ? x.name.trim() : "";
  if (!name || name.length > 60) throw new UserError("Give it a name of up to 60 characters");
  if (x.low !== null && !isQty(x.low)) throw new UserError("Check the amount to remind you at");
  if (x.useBy !== null && !isDate(x.useBy)) throw new UserError("Check the use-by date");
  if (x.price !== null && !whole(x.price, 0, 1_000_000)) throw new UserError("Check what it costs");
  return {
    name, item: typeof x.item === "string" ? x.item : null, place: checkPlace(x.place), qty: checkQty(x.qty), low: x.low as number | null, lasts: checkLasts(x.lasts),
    useBy: x.useBy as string | null, price: x.price as number | null,
  };
}
const isQty = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= MAX_QTY;
export function checkQty(v: unknown) {
  if (!isQty(v)) throw new UserError("Check how much you've got");
  return v;
}
export const round = (q: number) => +q.toFixed(2);

/** The food something is, unless it isn't one or the owner has taken it off the shared list. */
export const foodOf = (k: { item: string | null }, items: Items): Ingredient | null =>
  k.item !== null && (Object.hasOwn(INGREDIENTS, k.item) || Object.hasOwn(items, k.item) || isCustom(k.item)) ? ingredient(k.item, items) : null;
/** Where people usually keep a food. */
export const placeFor = (f: Ingredient): Place => (f.aisle === "Freezer" ? "Freezer" : f.aisle === "Fridge" || f.aisle === "Fruit and veg" ? "Fridge" : "Cupboard");
/** How much one press of + or − changes it by: one of something counted, or a quarter of a pack. */
export const stepOf = (f: Ingredient | null) => (f && (f.unit === "g" || f.unit === "ml") ? Math.max(1, Math.round(f.pack / 4)) : 1);

/** "low" when there's as little as they said, "check" when it's been as long as they said it lasts. */
export function reminder(k: Kept, today: string): "low" | "check" | null {
  if (k.low !== null && k.qty <= k.low) return "low";
  return k.lasts !== null && addDays(k.since, k.lasts) <= today ? "check" : null;
}
export const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** What needs topping up and isn't waiting on their list of extras already. */
export const toTopUp = (kitchen: Kept[], today: string, extras: { title: string; done: boolean }[]) =>
  kitchen.filter((k) => reminder(k, today) && !extras.some((e) => !e.done && sameTitle(e.title, k.name)));

/** How many days before its use-by date something needs using up. */
const SOON_DAYS = 3;
export const isPast = (k: { useBy: string | null }, today: string) => k.useBy !== null && k.useBy < today;
/** What's near its use-by date or past it, soonest first. */
export const useSoon = (kitchen: Kept[], today: string) =>
  kitchen.filter((k) => k.qty > 0 && k.useBy !== null && k.useBy <= addDays(today, SOON_DAYS)).sort((a, b) => a.useBy!.localeCompare(b.useBy!));

/** How much there is of each food that hasn't gone off, by ingredient id. The same food can be in two places. */
export function foodAtHome(kitchen: Kept[], items: Items, today: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of kitchen) if (k.item !== null && foodOf(k, items) && !isPast(k, today)) out[k.item] = (out[k.item] ?? 0) + k.qty;
  return out;
}

const soonestFirst = (a: { useBy: string | null }, b: { useBy: string | null }) => (a.useBy ?? "9").localeCompare(b.useBy ?? "9");
/**
 * What the kitchen gives one week's shop: `keeps` is for the `stock` table, and `lots` is food with a use-by date, which only meals by then can use.
 * Stock is compared with what the whole week needs, so for a week that's started, what's already been cooked from the kitchen goes back on. For a later
 * week, what the meals before it will use comes off. `meals` is everything planned from the start of this week to the end of that one. Food
 * bought for the week is on its shopping list already, so it's left out.
 */
export function kitchenStock(o: {
  kitchen: Kept[]; items: Items; menu: Menu; portions: number; week: string; today: string; meals: Meal[]; bought: Set<string>;
}): { keeps: Record<string, number>; lots: Lot[] } {
  const later = o.week > o.today;
  const keeps: Record<string, number> = {};
  const lots: Lot[] = [];
  for (const id of new Set(o.kitchen.flatMap((k) => (k.item !== null && foodOf(k, o.items) && !o.bought.has(k.item) ? k.item : [])))) {
    const all = o.kitchen.filter((k) => k.item === id);
    const counted = all.map((k) => k.counted).sort().at(-1)!;
    const uses = (want: (m: Meal) => boolean) => o.meals.filter(want).reduce((n, m) => n + (o.menu.get(m.recipeId)?.uses[id] ?? 0) * o.portions, 0);
    /** Its food is still in the amounts they gave us. */
    const toCome = (m: Meal) => !m.cooked && m.date >= counted;
    let off = later ? uses((m) => m.date < o.week && toCome(m)) : 0;
    let left = later ? 0 : uses((m) => m.date >= o.week && !toCome(m));
    for (const k of all.filter((k) => !isPast(k, o.today)).sort(soonestFirst)) {
      const qty = Math.max(0, k.qty - off);
      off -= k.qty - qty;
      if (k.useBy === null) left += qty;
      else if (qty > 0 && k.useBy >= o.week) lots.push({ item: id, qty, by: k.useBy });
    }
    if (left > 0) keeps[id] = left;
  }
  return { keeps, lots: lots.sort((a, b) => a.by.localeCompare(b.by)) };
}

/** What a meal needs that isn't at home, or not enough of it. An exact product counts as the food it is. */
export function missingFrom(recipe: Recipe, home: Record<string, number>, portions: number, items: Items): string[] {
  const need: Record<string, number> = {}, has: Record<string, number> = {};
  for (const [id, q] of Object.entries(recipe.uses)) need[baseId(id, items)] = (need[baseId(id, items)] ?? 0) + q * portions;
  for (const [id, q] of Object.entries(home)) has[baseId(id, items)] = (has[baseId(id, items)] ?? 0) + q;
  return Object.keys(need).filter((id) => (has[id] ?? 0) < need[id] - 1e-6);
}
export type CanMake = { recipe: Recipe; /** ingredients they'd need to buy, or more of */ missing: string[] };
/** Meals they have at least half the ingredients for, and at most three to buy: fewest to buy first, then the ones that use the most of what they have, above all what's going off. */
export function canMake(menu: Menu, kitchen: Kept[], portions: number, p: Pricing, today: string): CanMake[] {
  const home = foodAtHome(kitchen, p.items, today);
  const soon = new Set(useSoon(kitchen, today).map((k) => k.item));
  return [...menu.values()].filter((x) => x.rating !== "no" && plannable(x, p)).flatMap((recipe) => {
    const missing = missingFrom(recipe, home, portions, p.items);
    const ids = new Set(Object.keys(recipe.uses).map((id) => baseId(id, p.items)));
    if (missing.length > 3 || missing.length * 2 > ids.size) return [];
    const uses = Object.entries(recipe.uses).map(([id, q]) => ({ id: baseId(id, p.items), q })).filter(({ id }) => !missing.includes(id))
      .reduce((n, { id, q }) => n + ((q * portions) / ingredient(id, p.items).pack) * packPrice(id, p) * (soon.has(id) ? 5 : 1), 0);
    return [{ recipe, missing, uses }];
  }).sort((a, b) => a.missing.length - b.missing.length || b.uses - a.uses).map(({ recipe, missing }) => ({ recipe, missing }));
}

/** What cooking this much of a recipe takes out of the kitchen: as much as there is, soonest use-by date first. */
export function takeFor(kitchen: Kept[], recipe: Recipe, portions: number, items: Items): Taken[] {
  const rows = kitchen.filter((k) => k.item !== null && k.qty > 0).sort(soonestFirst).map((k) => ({ id: k.id, item: k.item!, left: k.qty }));
  const took = new Map<number, Taken>();
  for (const [id, q] of Object.entries(recipe.uses)) {
    let need = q * portions;
    for (const r of rows.filter((r) => baseId(r.item, items) === baseId(id, items))) {
      const qty = Math.min(need, r.left);
      if (qty <= 0) continue;
      took.set(r.id, { id: r.id, item: r.item, qty: (took.get(r.id)?.qty ?? 0) + qty });
      r.left -= qty;
      need -= qty;
    }
  }
  return [...took.values()].map((t) => ({ ...t, qty: round(t.qty) })).filter((t) => t.qty > 0);
}

/** Where new shopping goes: on top of what's there, in a row that's empty, or in a row of its own because what's there has a use-by date the new one doesn't. `moved` is the row whose reminders it takes over. */
export function rowFor(kitchen: Kept[], x: { item: string | null; name: string }): { into: Kept | null; moved: Kept | null } {
  const same = kitchen.filter((k) => (x.item !== null ? k.item === x.item : k.item === null && sameTitle(k.name, x.name)));
  const into = same.find((k) => k.useBy === null) ?? same.find((k) => k.qty === 0) ?? null;
  return { into, moved: into ? null : same[0] ?? null };
}

const sameThing = (a: { item: string | null; name: string }, b: { item: string | null; name: string }) => (a.item !== null || b.item !== null ? a.item === b.item : sameTitle(a.name, b.name));
/** How much they got last time, to start from this time. */
export const lastTopUp = (x: { item: string | null; name: string }, log: KitchenEvent[]) =>
  log.filter((e) => e.kind === "topped" && sameThing(e, x)).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)[0]?.qty ?? null;
/** About how many days pass between top-ups: the middle of the gaps, once there have been two. Null until then. */
export function learned(x: { item: string | null; name: string }, log: KitchenEvent[]): number | null {
  const dates = [...new Set(log.filter((e) => e.kind === "topped" && sameThing(e, x)).map((e) => e.date))].sort();
  const gaps = dates.slice(1).map((d, i) => (Date.parse(d) - Date.parse(dates[i])) / 86_400_000).sort((a, b) => a - b);
  if (gaps.length < 2) return null;
  const mid = gaps.length / 2;
  return Math.min(MAX_LASTS, Math.round((gaps[Math.floor(mid)] + gaps[Math.ceil(mid) - 1]) / 2));
}
/** The days to suggest reminding them after: when they have no reminder, or one that's well out. */
export function hint(k: Kept, log: KitchenEvent[]): number | null {
  const days = k.hints ? learned(k, log) : null;
  if (days === null || (k.lasts === null && k.low !== null)) return null;
  return k.lasts === null || Math.abs(days - k.lasts) > Math.max(3, k.lasts * 0.3) ? days : null;
}
/** "3 weeks", or "10 days" when it isn't a whole number of weeks. */
export const showDays = (n: number) => (n % 7 === 0 ? `${n / 7} ${n === 7 ? "week" : "weeks"}` : `${n} ${n === 1 ? "day" : "days"}`);

/** Roughly what things that aren't food cost a month: what a top-up costs, over how long it really lasts or else how long they said. `unknown` needs one of those. */
export function householdCost(kitchen: Kept[], log: KitchenEvent[]) {
  const rows: { k: Kept; monthly: number }[] = [], unknown: Kept[] = [];
  for (const k of kitchen.filter((k) => k.item === null)) {
    const days = learned(k, log) ?? k.lasts;
    if (k.price !== null && days) rows.push({ k, monthly: Math.round((k.price * 365) / 12 / days) });
    else unknown.push(k);
  }
  return { rows: rows.sort((a, b) => b.monthly - a.monthly), unknown, total: rows.reduce((n, r) => n + r.monthly, 0) };
}
/** What was thrown away, newest first, and what it was worth this month and altogether. */
export function wasteOf(log: KitchenEvent[], today: string) {
  const rows = log.filter((e) => e.kind === "wasted").sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const sum = (list: KitchenEvent[]) => list.reduce((n, e) => n + (e.worth ?? 0), 0);
  return { rows, month: sum(rows.filter((e) => e.date.slice(0, 7) === today.slice(0, 7))), quarter: sum(rows.filter((e) => e.date > addDays(today, -90))) };
}
