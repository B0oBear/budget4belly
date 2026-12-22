import { allPayments, totalOf, type Bill } from "./bills";
import { monthOf, weekDays, weekMonths, weeksIn } from "./plan";

export type FoodPeriod = "week" | "month";
export type Range = { min: number; max: number };
export type WeekBudgets = Record<string, Range>;
/** What each week's food costs in one month: the groceries logged once it's been shopped for, the planned meals until then. */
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
  return whole([d.budgets[week] ? times(d.budgets[week], days / 7) : times(dayShare(d, month), days)]);
}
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

/** The month's plan: income (the amount in settings and any regular income), less regular costs, food and saving, leaves "everything else". Groceries only count against food. */
export function monthPlan(d: {
  settings: { monthlyIncome: number; monthlySaving: number; weeklyFood: number; foodPeriod: FoodPeriod; monthlyFood: number };
  month: string;
  budgets: WeekBudgets;
  bills: Bill[];
  incomes: Bill[];
  expenses: Row[];
}) {
  const add = (rows: { amount: number }[]) => rows.reduce((n, x) => n + x.amount, 0);
  const income = d.settings.monthlyIncome + totalOf(allPayments(d.incomes, d.month));
  const bills = totalOf(allPayments(d.bills, d.month));
  // the most each week may cost; weeks with their own budget move the month up or down
  const changed = Object.entries(d.budgets).filter(([week]) => week.startsWith(d.month)).reduce((n, [, b]) => n + b.max - d.settings.weeklyFood, 0);
  const food = d.settings.foodPeriod === "month" ? d.settings.monthlyFood : Math.max(0, Math.round((d.settings.weeklyFood * 52) / 12) + changed);
  const other = income - bills - food - d.settings.monthlySaving;
  const foodSpent = add(d.expenses.filter((e) => e.category === "Groceries"));
  const otherSpent = add(d.expenses) - foodSpent;
  return { income, bills, food, other, foodSpent, otherSpent, otherLeft: other - otherSpent };
}
