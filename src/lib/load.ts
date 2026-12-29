import { redirect } from "@tanstack/react-router";
import { getMonthFood, getPlanner } from "../server/planner";
import type { PlannedWeek } from "./advice";
import { householdOf } from "./eaters";
import { switched } from "./fresh";
import type { Menu } from "./food";

/** Someone else can sign in in another tab after the page has asked who it's for and before its data comes, so check whose that is too. */
function checked<T extends { userId: number }>(d: T): T {
  if (switched(d.userId)) throw redirect({ href: location.pathname + location.search, reloadDocument: true });
  return d;
}
/** Always load `getPlanner` through this or `loadPlanner`. */
export const askPlanner = async (q: { week?: string; month?: string } = {}) => checked(await getPlanner({ data: q }));

/** Loader for the planner pages: a new account fills in the food form, then the money one, first. */
export async function loadPlanner(q: { week?: string; month?: string } = {}) {
  const d = await askPlanner(q);
  if (!d.needs) throw redirect({ to: "/food" });
  if (!d.settings) throw redirect({ to: "/setup" });
  return { ...d, needs: d.needs, settings: d.settings };
}
/** The same with what the month's food costs, which `monthPlan` needs. */
export async function loadBudget(q: { month?: string } = {}) {
  const d = await loadPlanner(q);
  return { ...d, food: checked(await getMonthFood({ data: { month: d.month } })).food };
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
