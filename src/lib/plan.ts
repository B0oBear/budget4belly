// Dates (plain YYYY-MM-DD strings, weeks start on the day the user picks) and the weekly meal picker.
import { planPool, shoppingList, shopTotal, PLANNED_SLOTS, type Menu, type Pricing, type Slot } from "./food";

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
export const addMonths = (month: string, n: number) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
const show = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
export const dayName = (date: string) => show(date, { weekday: "long" });
export const shortDate = (date: string) => show(date, { day: "numeric", month: "short" });
export const monthName = (month: string) => show(`${month}-01`, { month: "long", year: "numeric" });

export type Meal = { date: string; slot: Slot; recipeId: string };
type Planned = (typeof PLANNED_SLOTS)[number];

/**
 * Fills the empty slots of a week, apart from snacks. Starts from a varied random week, then swaps meals for ones that bring the whole
 * shop closer to the budget (between min and max; a max of 0 is no budget, so anything fits). Several tries, the later ones allowing more repeats; the first that
 * fits wins, else the closest found. A slot no recipe suits stays empty.
 */
export function pickMeals(o: {
  week: string; keep: Meal[]; menu: Menu; people: number; budget: { min: number; max: number }; pricing: Pricing; have: Set<string>;
}): Meal[] {
  const cost = (meals: Meal[]) => shopTotal(shoppingList(o.menu, meals.map((m) => m.recipeId), o.people, o.pricing), o.have);
  const taken = new Set(o.keep.map((m) => `${m.date} ${m.slot}`));
  const pools = Object.fromEntries(PLANNED_SLOTS.map((s) => [s, planPool(s, o.menu, o.pricing).map((x) => x.id)])) as Record<Planned, string[]>;
  // how often one recipe may appear in the week: dinners vary most
  const varied = { breakfast: 3, lunch: 2, dinner: Math.ceil(7 / Math.max(1, pools.dinner.length)) };
  // going over is far worse than not reaching the bottom of the range
  const miss = (total: number) => (!o.budget.max ? 0 : total > o.budget.max ? (total - o.budget.max) * 100 : Math.max(0, o.budget.min - total));
  // tight budgets: cook once, eat it again, so fewer part-used packs
  const repeats = { breakfast: 7, lunch: 4, dinner: 3 };
  const any = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

  let best: Meal[] = [];
  let bestMiss = Infinity;
  for (let attempt = 0; attempt < 12; attempt++) {
    const limit = attempt < 5 ? varied : repeats;
    const all = [...o.keep];
    const allowed = (slot: Planned, except?: Meal) => {
      const used = (id: string) => all.filter((m) => m !== except && m.slot === slot && m.recipeId === id).length;
      const free = pools[slot].filter((id) => used(id) < limit[slot]);
      return free.length ? free : pools[slot];
    };
    const added: (Meal & { slot: Planned })[] = [];
    for (const date of weekDays(o.week)) {
      for (const slot of PLANNED_SLOTS) {
        if (taken.has(`${date} ${slot}`) || !pools[slot].length) continue;
        const meal = { date, slot, recipeId: any(allowed(slot)) };
        all.push(meal);
        added.push(meal);
      }
    }
    if (!added.length) return [];
    let off = miss(cost(all));
    for (let i = 0; i < 350 && off > 0; i++) {
      const meal = any(added);
      const before = meal.recipeId;
      meal.recipeId = any(allowed(meal.slot, meal));
      const next = miss(cost(all));
      if (next <= off) off = next;
      else meal.recipeId = before;
    }
    if (off < bestMiss) [best, bestMiss] = [added, off];
    if (off === 0) break;
  }
  return best;
}
