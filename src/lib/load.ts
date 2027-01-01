import { redirect } from "@tanstack/react-router";
import { getKitchenLog } from "../server/kitchen";
import { getMonthFood, getPlanner } from "../server/planner";
import type { PlannedWeek } from "./advice";
import { householdOf } from "./eaters";
import { switched } from "./fresh";
import type { Menu } from "./food";

/** Someone else can sign in in another tab after the page has asked who it's for and before its data comes, so check whose that is too. `page` is the id in the loader's `context.user`. */
function checked<T extends { userId: number }>(d: T, page: number): T {
  if (switched(d.userId, page)) throw redirect({ href: location.pathname + location.search, reloadDocument: true });
  return d;
}
/** Always load `getPlanner` through this or `loadPlanner`. */
export const askPlanner = async (page: number, q: { week?: string; month?: string } = {}) => checked(await getPlanner({ data: q }), page);

/** Loader for the planner pages: a new account fills in the food form, then the money one, first. */
export async function loadPlanner(page: number, q: { week?: string; month?: string } = {}) {
  const d = await askPlanner(page, q);
  if (!d.needs) throw redirect({ to: "/food" });
  if (!d.settings) throw redirect({ to: "/setup" });
  return { ...d, needs: d.needs, settings: d.settings };
}
/** The same with what the month's food costs, which `monthPlan` needs. */
export async function loadBudget(page: number, q: { month?: string } = {}) {
  const d = await loadPlanner(page, q);
  const [food, log] = await Promise.all([getMonthFood({ data: { month: d.month } }), getKitchenLog()]);
  return { ...d, food: checked(food, page).food, log: checked(log, page).log };
}
/** The same as `loadPlanner`, with what they've topped up and thrown away. */
export async function loadKitchen(page: number, q: { week?: string } = {}) {
  const [d, log] = await Promise.all([loadPlanner(page, q), getKitchenLog()]);
  return { ...d, log: checked(log, page).log };
}
export type Planner = Awaited<ReturnType<typeof loadPlanner>>;

/** The week on show, as the sums in lib/advice.ts take it. */
export function plannedWeek(d: Planner, menu: Menu): PlannedWeek {
  const { people, size, kcal } = householdOf(d.settings);
  return {
    week: d.week, today: d.today, meals: d.meals, menu, people, size, kcal, stock: d.stock,
    pricing: { currency: d.settings.currency, prices: d.prices, base: d.base, items: d.items },
    have: new Set(Object.keys(d.marks).filter((i) => d.marks[i] === "have")),
  };
}
