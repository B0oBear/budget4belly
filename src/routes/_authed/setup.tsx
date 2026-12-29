import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { BudgetFields, readRange } from "../../components/BudgetFields";
import { EatersFields } from "../../components/EatersFields";
import { ErrorLine, fromMinor, toMinorOrNil, useRun } from "../../components/ui";
import { usualBudget, type FoodPeriod } from "../../lib/budget";
import { eatersOf, newEater, type Eater } from "../../lib/eaters";
import { CURRENCIES, type Currency } from "../../lib/food";
import { dayName, MONDAY, weekDays } from "../../lib/plan";
import { askPlanner } from "../../lib/load";
import { saveSettings } from "../../server/planner";

/** The days of the week, Monday first, as [weekStart value, name]. 2024-01-01 was a Monday. */
const DAYS = weekDays("2024-01-01").map((d, i) => [(i + 1) % 7, dayName(d)] as const);

export const Route = createFileRoute("/_authed/setup")({
  loader: ({ context }) => askPlanner(context.user.id),
  head: () => ({ meta: [{ title: "Settings | Budget for Your Belly" }] }),
  component: Setup,
});

function Setup() {
  const { settings: s } = Route.useLoaderData();
  const router = useRouter();
  const { run, busy, error } = useRun();
  const [period, setPeriod] = useState<FoodPeriod>(s?.foodPeriod ?? "week");
  const [eaters, setEaters] = useState<Eater[]>(s ? eatersOf(s) : [newEater()]);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ok = await run(() => {
      const m = (k: string) => toMinorOrNil(f.get(k));
      const food = readRange(f, true);
      return saveSettings({
        data: {
          currency: f.get("currency"), eaters, foodPeriod: period,
          // the other kind keeps what it had, in case they switch back
          weeklyFood: period === "week" ? food.max : s?.weeklyFood ?? 0, weeklyFoodMin: period === "week" ? food.min : s?.weeklyFoodMin ?? 0,
          monthlyFood: period === "month" ? food.max : s?.monthlyFood ?? 0, monthlyFoodMin: period === "month" ? food.min : s?.monthlyFoodMin ?? 0,
          monthlyIncome: m("monthlyIncome"), monthlySaving: m("monthlySaving"), goalName: f.get("goalName"), goalTarget: m("goalTarget"),
          weekStart: Number(f.get("weekStart")),
        },
      });
    });
    if (ok) await router.navigate({ to: s ? "/dashboard" : "/meals" });
  }
  const cash = (name: string, label: string, value: number | undefined, hint?: string) => (
    <label>
      {label}
      <input name={name} inputMode="decimal" placeholder="0" defaultValue={value ? fromMinor(value) : ""} />
      {hint && <small>{hint}</small>}
    </label>
  );
  return (
    <main className="page narrow">
      <h1>{s ? "Settings" : "Set your budget"}</h1>
      <p className="muted">Everything here is optional. Any amount you leave blank counts as 0{!s && ", and you can fill it in whenever you like"}.</p>
      <form className="form" onSubmit={onSubmit}>
        <EatersFields value={eaters} onChange={setEaters} />
        <fieldset className="card form">
          <legend>Food budget</legend>
          <p className="muted">For everyone you're feeding. You can set a different budget for any week later.</p>
          <div className="choices" role="radiogroup" aria-label="Budget by the week or month">
            <label className="choice">
              <input type="radio" name="foodPeriod" checked={period === "week"} onChange={() => setPeriod("week")} />
              <span>Weekly<small>The same amount for each week's shop</small></span>
            </label>
            <label className="choice">
              <input type="radio" name="foodPeriod" checked={period === "month"} onChange={() => setPeriod("month")} />
              <span>Monthly<small>One amount for the calendar month, shared out by day</small></span>
            </label>
          </div>
          {period === "month" && <p className="muted">You still plan whole weeks. When a week runs into the next month, each day's food counts towards the month it's in.</p>}
          <BudgetFields key={period} value={s ? usualBudget(s, period) : undefined} optional />
          <label>
            Week starts on
            <select name="weekStart" defaultValue={s?.weekStart ?? MONDAY}>
              {DAYS.map(([n, name]) => <option key={n} value={n}>{name}</option>)}
            </select>
            <small>Your meal plan and shopping list run from this day{period === "week" && ", and so does your budget"}.</small>
          </label>
          <label>
            Currency
            <select name="currency" defaultValue={s?.currency ?? "GBP"}>
              {(Object.keys(CURRENCIES) as Currency[]).map((c) => <option key={c} value={c}>{CURRENCIES[c].label}</option>)}
            </select>
            <small>Food prices start as UK supermarket estimates. Outside the UK they're rougher.</small>
          </label>
        </fieldset>
        <fieldset className="card form">
          <legend>Money</legend>
          {cash("monthlyIncome", "Monthly take-home income", s?.monthlyIncome, "Add benefits, a second job or other regular income on the Budget page, not here.")}
          {cash("monthlySaving", "Amount you aim to save each month", s?.monthlySaving, "Only what you really add to savings comes off what's left to spend.")}
          <label>
            What you're saving for
            <input name="goalName" maxLength={60} defaultValue={s?.goalName ?? ""} placeholder="Emergency fund" />
          </label>
          {cash("goalTarget", "How much you need for it", s?.goalTarget)}
        </fieldset>
        <ErrorLine error={error} />
        <button type="submit" disabled={busy}>{busy ? "Saving…" : s ? "Save settings" : "Save and plan meals"}</button>
      </form>
    </main>
  );
}
