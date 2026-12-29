import { allPayments, totalOf, type Bill } from "./bills";
import { monthOf, weekDays, weekMonths, weeksIn } from "./plan";

export type FoodPeriod = "week" | "month";
export type Range = { min: number; max: number };
export type WeekBudgets = Record<string, Range>;
/** What each week's food costs in one month: the groceries logged once it's been shopped for, the planned meals until then.
 * Only counts the week's days in that month. */
export type MonthFood = Record<string, { planned: number; shopped: boolean; cost: number }>;

/** The food budget for one week: its own if one was set, else the usual one. `min` is 0 for a single amount, `max` is 0 when
 * no budget is set. */
export function budgetFor(d: FoodBudget, week: string): Range {
  if (d.budgets[week]) return d.budgets[week];
  const { settings: s } = d;
  if (s.foodPeriod === "week") return { min: s.weeklyFoodMin, max: s.weeklyFood };
  return whole(weekMonths(week).map(({ month, days }) => times(dayShare(d, month), days.length)));
}
type FoodBudget = {
  settings: { foodPeriod: FoodPeriod; weeklyFood: number; weeklyFoodMin: number; monthlyFood: number; monthlyFoodMin: number; weekStart: number };
  budgets: WeekBudgets;
};
const times = (r: Range, n: number): Range => ({ min: r.min * n, max: r.max * n });
/** Adds up part-pence amounts. A budget squeezed to nothing stays at a penny, because 0 means there isn't one. */
function whole(parts: Range[]): Range {
  const sum = (k: keyof Range) => parts.reduce((n, p) => n + p[k], 0);
  const max = sum("max") > 0 ? Math.max(1, Math.round(sum("max"))) : 0;
  const min = Math.min(Math.round(sum("min")), max);
  return { min: min === max ? 0 : min, max };
}
/**
 * With a monthly budget, what one ordinary day of the month may cost (not rounded). The month's total is fixed, so a week with its
 * own budget takes its share out first and the other days split what's left evenly.
 */
function dayShare({ settings: s, budgets }: FoodBudget, month: string): Range {
  if (!s.monthlyFood) return { min: 0, max: 0 };
  let { monthlyFood: max, monthlyFoodMin: min } = s;
  let days = 0;
  for (const week of weeksIn(month, s.weekStart)) {
    const here = weekDays(week).filter((d) => monthOf(d) === month).length;
    const own = budgets[week];
    if (own) {
      max -= (own.max * here) / 7;
      min -= ((own.min || own.max) * here) / 7;
    } else days += here;
  }
  if (!days) return { min: 0, max: 0 };
  // a hair above zero, so whole() can tell a used-up month from one with no budget
  return { min: Math.max(0, min) / days, max: Math.max(1e-6, max) / days };
}
/** The part of a week's budget that comes out of one month. */
export function budgetInMonth(d: FoodBudget, week: string, month: string): Range {
  const days = weekMonths(week).find((m) => m.month === month)?.days.length ?? 0;
  const { settings: s } = d;
  const own = d.budgets[week] ?? (s.foodPeriod === "week" ? { min: s.weeklyFoodMin, max: s.weeklyFood } : null);
  return whole([own ? times(own, days / 7) : times(dayShare(d, month), days)]);
}
/** The part of a week's shop that feeds the days in one month, for weekly budgets. */
export const shopInMonth = (amount: number, week: string, month: string) =>
  Math.round((amount * (weekMonths(week).find((m) => m.month === month)?.days.length ?? 0)) / 7);
/** The two kinds of usual budget, as the settings form shows them: the saved one, or a rough match for the other kind. */
export function usualBudget(s: FoodBudget["settings"], period: FoodPeriod): Range {
  const week = { min: s.weeklyFoodMin, max: s.weeklyFood };
  const month = { min: s.monthlyFoodMin, max: s.monthlyFood };
  if (period === s.foodPeriod) return period === "week" ? week : month;
  if (period === "week") return week.max ? week : whole([times(month, 12 / 52)]);
  return month.max ? month : whole([times(week, 52 / 12)]);
}
export const showRange = (r: Range, fmt: (n: number) => string) => (r.min > 0 ? `${fmt(r.min)} to ${fmt(r.max)}` : fmt(r.max));

/** What to call the savings pot when they haven't named a goal. */
export const goalLabel = (s: { goalName: string }) => s.goalName || "Savings";

type Row = { category: string; amount: number };

/**
 * The month's plan. Income (the amount in settings and any regular income), less regular costs, food and what they really put in savings, leaves `other`, and `otherLeft` is
 * the "Left to spend" every page shows: `other` less what's been spent on it and any food over its budget. Food under budget stays set aside for food.
 * `settings.monthlySaving` is only what they aim to save, so saving less is fine. Money taken out of savings can be spent again. A week's food leftover moved
 * to savings (it has a `week`) isn't taken off, because the whole food budget already was.
 */
export function monthPlan(d: {
  settings: FoodBudget["settings"] & { monthlyIncome: number };
  month: string;
  budgets: WeekBudgets;
  food: MonthFood;
  bills: Bill[];
  incomes: Bill[];
  expenses: Row[];
  monthSavings: { amount: number; week: string | null }[];
}) {
  const add = (rows: { amount: number }[]) => rows.reduce((n, x) => n + x.amount, 0);
  const income = d.settings.monthlyIncome + totalOf(allPayments(d.incomes, d.month));
  const bills = totalOf(allPayments(d.bills, d.month));
  // a weekly budget counts for the days in this month, as the costs do, so keeping to it every week is never over
  const food = d.settings.foodPeriod === "month" ? d.settings.monthlyFood : weeksIn(d.month, d.settings.weekStart).reduce((n, w) => n + budgetInMonth(d, w, d.month).max, 0);
  const foodCost = Object.values(d.food).reduce((n, w) => n + w.cost, 0);
  const foodOver = Math.max(0, foodCost - food);
  const saved = add(d.monthSavings.filter((x) => !x.week));
  const other = income - bills - food - saved;
  const otherSpent = add(d.expenses.filter((e) => e.category !== "Groceries"));
  return { income, bills, food, foodCost, foodOver, saved, other, otherSpent, otherLeft: other - otherSpent - foodOver };
}
