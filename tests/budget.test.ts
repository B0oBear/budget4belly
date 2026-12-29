import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { MonthFood } from "../src/lib/budget.ts";

// lib files import each other without the .ts that Node wants
registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { budgetInMonth, monthPlan, shopInMonth } = await import("../src/lib/budget.ts");
const { weeksIn } = await import("../src/lib/plan.ts");

const settings = {
  foodPeriod: "week" as "week" | "month", weeklyFood: 5500, weeklyFoodMin: 0, monthlyFood: 0, monthlyFoodMin: 0, weekStart: 1, monthlyIncome: 200000,
};
const plan = (x: Partial<Parameters<typeof monthPlan>[0]> = {}) =>
  monthPlan({ settings, month: "2026-12", budgets: {}, food: {}, bills: [], incomes: [], expenses: [], monthSavings: [], ...x });
const week = (cost: number, shopped = false): MonthFood[string] => ({ planned: cost, shopped, cost });

test("food over its budget comes off what's left, planned or spent", () => {
  const base = plan();
  const over = plan({ food: { "2026-12-07": week(base.food, true), "2026-12-14": week(5000) } });
  assert.equal(over.foodOver, 5000);
  assert.equal(over.otherLeft, base.otherLeft - 5000);
});
test("food under its budget stays set aside", () => {
  const under = plan({ food: { "2026-12-07": week(1000, true) } });
  assert.equal(under.foodOver, 0);
  assert.equal(under.otherLeft, plan().otherLeft);
});
test("groceries only count against food", () => {
  const p = plan({ expenses: [{ category: "Groceries", amount: 5000 }, { category: "Fun", amount: 1200 }] });
  assert.equal(p.otherSpent, 1200);
  assert.equal(p.otherLeft, plan().otherLeft - 1200);
});
test("only what's really saved comes off what's left, and money taken out goes back", () => {
  const saved = (...monthSavings: { amount: number; week: string | null }[]) => plan({ monthSavings }).otherLeft - plan().otherLeft;
  assert.equal(saved({ amount: 50000, week: null }), -50000);
  assert.equal(saved({ amount: 50000, week: null }, { amount: -20000, week: null }), -30000);
  assert.equal(saved({ amount: -20000, week: null }), 20000);
});
test("a food leftover moved to savings isn't taken off twice", () => {
  assert.equal(plan({ monthSavings: [{ amount: 1000, week: "2026-12-07" }] }).otherLeft, plan().otherLeft);
});
test("keeping to a weekly budget every week is never over, in any month", () => {
  for (const weekStart of [0, 1, 6]) {
    for (const month of ["2026-02", "2026-11", "2026-12", "2027-01"]) {
      const food = Object.fromEntries(weeksIn(month, weekStart).map((w) => [w, week(shopInMonth(5500, w, month), true)]));
      assert.equal(plan({ month, food, settings: { ...settings, weekStart } }).foodOver, 0, `${month} from day ${weekStart}`);
    }
  }
});
test("a week in two months is shared between them by day", () => {
  assert.equal(shopInMonth(5500, "2026-12-28", "2026-12") + shopInMonth(5500, "2026-12-28", "2027-01"), 5500);
  assert.equal(shopInMonth(7000, "2026-12-28", "2026-12"), 4000);
  assert.equal(budgetInMonth({ settings, budgets: { "2026-12-28": { min: 0, max: 7000 } } }, "2026-12-28", "2026-12").max, 4000);
});
test("a week's own budget moves the month", () => {
  assert.equal(plan({ budgets: { "2026-12-07": { min: 0, max: 6500 } } }).food, plan().food + 1000);
});
test("a monthly budget is the amount they set", () => {
  assert.equal(plan({ settings: { ...settings, foodPeriod: "month", monthlyFood: 24000 } }).food, 24000);
});
