// Dates (plain YYYY-MM-DD strings, weeks start on the day the user picks) and the weekly meal picker.
import { DAY_KCAL } from "./eaters";
import { costPerPerson, ingredient, noNutrition, nutrition, packPrice, planPool, shoppingList, shopTotal, PLANNED_SLOTS, type Menu, type Pricing, type Rating, type Slot } from "./food";

export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const isDate = (s: unknown): s is string =>
  typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && addDays(s, 0) === s;
export const isMonth = (s: unknown): s is string => typeof s === "string" && isDate(`${s}-01`);
export const MONDAY = 1;
/** The first day of the week `date` is in, for weeks that start on `start` (0 is Sunday, 6 is Saturday). */
export const weekOf = (date: string, start: number) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() - start + 7) % 7));
/**
 * Weeks are stored under a Monday whatever day the user's start on, so changing that day keeps what was saved for them.
 * A week's key is the Monday-to-Sunday week it shares most days with (at least 4). `weekFromKey` is the way back.
 */
export const weekKey = (week: string) => weekOf(addDays(week, 3), MONDAY);
export const weekFromKey = (key: string, start: number) => weekOf(addDays(key, 3), start);
export const weekDays = (week: string) => Array.from({ length: 7 }, (_, i) => addDays(week, i));
export const monthOf = (date: string) => date.slice(0, 7);
/** The days of a week by month, in order: one month, or two when the week runs from one into the next. */
export function weekMonths(week: string): { month: string; days: string[] }[] {
  const days = weekDays(week);
  return [...new Set(days.map(monthOf))].map((month) => ({ month, days: days.filter((d) => monthOf(d) === month) }));
}
/** Every week with a day in the month, for weeks that start on `start`. */
export function weeksIn(month: string, start: number): string[] {
  const weeks: string[] = [];
  for (let w = weekOf(`${month}-01`, start); w < `${addMonths(month, 1)}-01`; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}
export const addMonths = (month: string, n: number) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
const show = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
export const dayName = (date: string) => show(date, { weekday: "long" });
export const shortDate = (date: string) => show(date, { day: "numeric", month: "short" });
/** "Thu 24 Dec" */
export const dayDate = (date: string) => show(date, { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
/** "24 Dec 2026" */
export const fullDate = (date: string) => show(date, { day: "numeric", month: "short", year: "numeric" });
export const monthOnly = (month: string) => show(`${month}-01`, { month: "long" });
export const monthName = (month: string) => show(`${month}-01`, { month: "long", year: "numeric" });

/** `leftover` is a meal cooked with an earlier one (batches in lib/advice.ts). */
export type Meal = { date: string; slot: Slot; recipeId: string; leftover?: boolean; /** they've said they cooked it, so its food is out of their kitchen */ cooked?: boolean };

/** Food at home that has to be eaten by a date. */
export type Lot = { item: string; qty: number; by: string };
/** How much of each lot these meals use in time, for lots in date order. Only meals still to cook count, from `from` on. */
export function usable(lots: Lot[], meals: Meal[], menu: Menu, portions: number, from: string): number[] {
  const spent: Record<string, number> = {};
  return lots.map(({ item, qty, by }) => {
    const need = meals.reduce((n, m) => (m.cooked || m.date < from || m.date > by ? n : n + (menu.get(m.recipeId)?.uses[item] ?? 0) * portions), 0);
    const used = Math.min(qty, Math.max(0, need - (spent[item] ?? 0)));
    spent[item] = (spent[item] ?? 0) + used;
    return used;
  });
}
/** The stock with what these meals use of the lots added to it. */
export function withLots(stock: Record<string, number>, lots: Lot[], used: number[]): Record<string, number> {
  if (!lots.length) return stock;
  const out = { ...stock };
  lots.forEach((l, i) => { if (used[i] > 0) out[l.item] = (out[l.item] ?? 0) + used[i]; });
  return out;
}
/** How much worse it is to waste food that goes off than food that keeps. */
const GOES_OFF = 3;
/** How many times likelier than an unrated meal a plan is to try one. The limits on repeats still hold, so weeks stay varied. */
const LIKELIER: Partial<Record<Rating, number>> = { love: 4, like: 2 };

/** How far a day of single portions can be from DAY_KCAL before a plan minds. */
const KCAL_SLACK = 100;

/**
 * Fills the empty slots of a week. Starts from a varied random week, then swaps meals for ones that bring the whole
 * shop closer to the budget (between min and max; a max of 0 is no budget, so anything fits). Several tries, the later ones allowing more repeats; the first that
 * fits wins, else the closest found. A slot no recipe suits stays empty. With `stock` already at home, the plan also tries to use it up,
 * and doesn't mind coming in under the budget. Meals rated thumbs up come up more often, as far as the budget allows.
 * With `only`, just that kind of meal is filled. The bottom of the budget doesn't count while other slots are still empty, so one kind isn't made dear to reach it.
 * Each day should come to about DAY_KCAL in single portions, which `portions` (how many to make of each meal) turns into everyone's calorie goal.
 */
export function pickMeals(o: {
  week: string; keep: Meal[]; menu: Menu; portions: number; budget: { min: number; max: number }; pricing: Pricing; have: Set<string>; stock: Record<string, number>; only?: Slot;
  /** Leaves days before this alone. */
  from?: string;
  /** Food at home to use by a date, in date order. It isn't in `stock`, because only meals in time can use it. */
  lots?: Lot[];
}): Meal[] {
  const { lots = [], from: start = "" } = o;
  const lotsUsed = (meals: Meal[]) => usable(lots, meals, o.menu, o.portions, start);
  const saved = [...Object.keys(o.stock), ...lots.map((l) => l.item)];
  const taken = new Set(o.keep.map((m) => `${m.date} ${m.slot}`));
  const pools = Object.fromEntries(PLANNED_SLOTS.map((s) => [s, planPool(s, o.menu, o.pricing).map((x) => x.id)])) as Record<Slot, string[]>;
  const fills = (date: string, slot: Slot) => date >= start && !taken.has(`${date} ${slot}`) && pools[slot].length > 0;
  const more = o.only && weekDays(o.week).some((date) => PLANNED_SLOTS.some((slot) => slot !== o.only && fills(date, slot)));
  const min = more ? 0 : o.budget.min;
  // how often one recipe may appear in the week: dinners vary most
  const varied = { breakfast: 3, lunch: 2, dinner: Math.ceil(7 / Math.max(1, pools.dinner.length)), snack: 2 };
  // when a week comes out over budget, the next tries pick from fewer, cheaper meals: random picks from them all rarely share packs
  const cheapest = Object.fromEntries(PLANNED_SLOTS.map((s) => {
    const cost = new Map(pools[s].map((id) => [id, costPerPerson(o.menu.get(id)!, o.pricing)]));
    return [s, [...pools[s]].sort((a, b) => cost.get(a)! - cost.get(b)!)];
  })) as Record<Slot, string[]>;
  const FEWEST = 10;
  let share = 1;
  const tooDear = (meals: Meal[]) =>
    o.budget.max > 0 && shopTotal(shoppingList(o.menu, meals.map((m) => m.recipeId), o.portions, o.pricing, withLots(o.stock, lots, lotsUsed(meals))), o.have) > o.budget.max;
  // null when some of it has no nutrition, because then a day can't be added up
  const kcal = new Map([...o.menu.values()].map((x) => [x.id, noNutrition(x, o.pricing.items).length ? null : nutrition([x], o.pricing.items).kcal]));
  /** Calories too few or too many over the week, counting only full days. */
  const offKcal = (meals: Meal[]) => {
    const days = new Map<string, (number | null)[]>();
    for (const m of meals) days.set(m.date, [...(days.get(m.date) ?? []), kcal.get(m.recipeId) ?? null]);
    return [...days.values()].filter((d) => d.length === PLANNED_SLOTS.length && !d.includes(null))
      .reduce((n, d) => n + Math.max(0, Math.abs(d.reduce<number>((sum, k) => sum + k!, 0) - DAY_KCAL) - KCAL_SLACK), 0);
  };
  // going over is far worse than not reaching the bottom of the range, or wasting what's left from last week
  const miss = (meals: Meal[]) => {
    const used = lotsUsed(meals);
    const list = shoppingList(o.menu, meals.map((m) => m.recipeId), o.portions, o.pricing, withLots(o.stock, lots, used));
    const total = shopTotal(list, o.have);
    const over = o.budget.max ? Math.max(0, total - o.budget.max) * 100 : 0;
    const hungry = offKcal(meals);
    if (!saved.length) return over + hungry + (over || !o.budget.max ? 0 : Math.max(0, min - total));
    const need = new Map(list.map((i) => [i.ing.id, i.need]));
    for (const [i, l] of lots.entries()) need.set(l.item, (need.get(l.item) ?? 0) - used[i]);
    const worth = (id: string, qty: number) => {
      const ing = ingredient(id, o.pricing.items);
      return ing ? (qty / ing.pack) * packPrice(id, o.pricing) : 0;
    };
    return over + hungry + Object.entries(o.stock).reduce((sum, [id, qty]) => sum + worth(id, Math.max(0, qty - (need.get(id) ?? 0))), 0)
      + lots.reduce((sum, l, i) => sum + worth(l.item, l.qty - used[i]) * GOES_OFF, 0);
  };
  // tight budgets: cook once, eat it again, so fewer part-used packs
  const repeats = { breakfast: 7, lunch: 4, dinner: 3, snack: 7 };
  const any = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

  const weight = (id: string) => LIKELIER[o.menu.get(id)?.rating ?? "ok"] ?? 1;
  const pick = (ids: string[]) => {
    let at = Math.random() * ids.reduce((sum, id) => sum + weight(id), 0);
    return ids.find((id) => (at -= weight(id)) < 0) ?? ids[ids.length - 1];
  };

  let best: Meal[] = [];
  let bestMiss = Infinity;
  for (let attempt = 0; attempt < (saved.length ? 6 : 12); attempt++) {
    const limit = attempt < (saved.length ? 3 : 5) ? varied : repeats;
    const from = Object.fromEntries(PLANNED_SLOTS.map((s) => [s, share === 1 ? pools[s] : cheapest[s].slice(0, Math.max(FEWEST, Math.ceil(pools[s].length * share)))])) as Record<Slot, string[]>;
    const all = [...o.keep];
    const allowed = (slot: Slot, except?: Meal) => {
      const used = (id: string) => all.filter((m) => m !== except && m.slot === slot && m.recipeId === id).length;
      const free = from[slot].filter((id) => used(id) < limit[slot]);
      return free.length ? free : from[slot];
    };
    const added: Meal[] = [];
    for (const date of weekDays(o.week)) {
      for (const slot of PLANNED_SLOTS) {
        if ((o.only && slot !== o.only) || !fills(date, slot)) continue;
        const meal = { date, slot, recipeId: pick(allowed(slot)) };
        all.push(meal);
        added.push(meal);
      }
    }
    if (!added.length) return [];
    let off = miss(all);
    for (let i = 0; i < 350 && off > 0; i++) {
      const meal = any(added);
      const before = meal.recipeId;
      meal.recipeId = pick(allowed(meal.slot, meal));
      const next = miss(all);
      if (next <= off) off = next;
      else meal.recipeId = before;
    }
    if (off < bestMiss) [best, bestMiss] = [added, off];
    if (off === 0) break;
    if (tooDear(all)) share /= 2;
  }
  return best;
}
