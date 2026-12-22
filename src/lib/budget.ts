export type Range = { min: number; max: number };
export type WeekBudgets = Record<string, Range>;

/** The food budget for one week: its own if one was set, else the usual one. `min` is 0 for a single amount, `max` is 0 when
 * no budget is set. */
export const budgetFor = (d: { settings: { weeklyFood: number; weeklyFoodMin: number }; budgets: WeekBudgets }, week: string): Range =>
  d.budgets[week] ?? { min: d.settings.weeklyFoodMin, max: d.settings.weeklyFood };
export const showRange = (r: Range, fmt: (n: number) => string) => (r.min > 0 ? `${fmt(r.min)} to ${fmt(r.max)}` : fmt(r.max));

/** What to call the savings pot when they haven't named a goal. */
export const goalLabel = (s: { goalName: string }) => s.goalName || "Savings";

type Row = { category: string; amount: number };

/** The month's plan: income, less bills, food and saving, leaves "everything else". Groceries only count against food. */
export function monthPlan(d: {
  settings: { monthlyIncome: number; monthlySaving: number; weeklyFood: number };
  month: string;
  budgets: WeekBudgets;
  bills: { amount: number }[];
  expenses: Row[];
}) {
  const add = (rows: { amount: number }[]) => rows.reduce((n, x) => n + x.amount, 0);
  const bills = add(d.bills);
  // the most each week may cost; weeks with their own budget move the month up or down
  const changed = Object.entries(d.budgets).filter(([week]) => week.startsWith(d.month)).reduce((n, [, b]) => n + b.max - d.settings.weeklyFood, 0);
  const food = Math.max(0, Math.round((d.settings.weeklyFood * 52) / 12) + changed);
  const other = d.settings.monthlyIncome - bills - food - d.settings.monthlySaving;
  const foodSpent = add(d.expenses.filter((e) => e.category === "Groceries"));
  const otherSpent = add(d.expenses) - foodSpent;
  return { bills, food, other, foodSpent, otherSpent, otherLeft: other - otherSpent };
}
