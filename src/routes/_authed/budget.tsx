import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { BudgetDialog } from "../../components/BudgetFields";
import { SpendForm } from "../../components/SpendForm";
import { ErrorLine, Meter, toMinor, useRun } from "../../components/ui";
import { budgetFor, budgetInMonth, goalLabel, monthPlan, showRange } from "../../lib/budget";
import { money } from "../../lib/food";
import { loadPlanner } from "../../lib/load";
import { addDays, addMonths, monthName, monthOnly, shortDate, weekMonths, weeksIn } from "../../lib/plan";
import { addBill, addSaving, deleteBill, deleteExpense, deleteSaving, getMonthFood } from "../../server/planner";

export const Route = createFileRoute("/_authed/budget")({
  validateSearch: (s: Record<string, unknown>): { month?: string } => (typeof s.month === "string" ? { month: s.month } : {}),
  loaderDeps: ({ search }) => ({ month: search.month }),
  loader: async ({ deps }) => {
    const d = await loadPlanner(deps);
    return { ...d, planned: d.settings.foodPeriod === "month" ? await getMonthFood({ data: { month: d.month } }) : null };
  },
  head: () => ({ meta: [{ title: "Budget | Budget for Your Belly" }] }),
  component: Budget,
});

function Budget() {
  const d = Route.useLoaderData();
  const { settings: s } = d;
  const { run, busy, error } = useRun();
  const fmt = (n: number) => money(n, s.currency);
  const p = monthPlan(d);
  const [budgetWeek, setBudgetWeek] = useState<string | null>(null);
  const weeks = [0, 7, 14, 21].map((n) => addDays(d.thisWeek, n));
  const { planned } = d;
  const plannedFood = planned ? Object.values(planned).reduce((n, x) => n + x, 0) : 0;
  const toGo = s.goalTarget - d.saved;
  const months = s.monthlySaving > 0 ? Math.ceil(toGo / s.monthlySaving) : 0;

  async function onBill(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (await run(() => addBill({ data: { name: f.get("name"), amount: toMinor(f.get("amount")) } }))) form.reset();
  }
  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (await run(() => addSaving({ data: { amount: toMinor(f.get("amount")) } }))) form.reset();
  }

  return (
    <main className="page">
      <div className="split">
        <h1>Budget</h1>
        <div className="weeknav">
          <Link to="/budget" search={{ month: addMonths(d.month, -1) }}>Previous</Link>
          <strong>{monthName(d.month)}</strong>
          <Link to="/budget" search={{ month: addMonths(d.month, 1) }}>Next</Link>
        </div>
      </div>
      <ErrorLine error={error} />
      <div className="columns">
        <div>
          <section className="card">
            <h2>Monthly plan</h2>
            <dl className="sum">
              <div><dt>Income</dt><dd>{fmt(s.monthlyIncome)}</dd></div>
              <div><dt>Bills</dt><dd>−{fmt(p.bills)}</dd></div>
              <div><dt>Food</dt><dd>−{fmt(p.food)}</dd></div>
              <div><dt>Saving</dt><dd>−{fmt(s.monthlySaving)}</dd></div>
              <div className="total"><dt>Everything else</dt><dd>{p.other < 0 ? `−${fmt(-p.other)}` : fmt(p.other)}</dd></div>
            </dl>
            {!s.monthlyIncome ? <p className="muted">Add your income to see what's left for everything else.</p> : p.other < 0 && <p className="error">Your plan is {fmt(-p.other)} more than you earn. Lower the food or saving amount, or check your bills.</p>}
            <p><Link to="/setup">Change these amounts</Link></p>
          </section>
          <section className="card">
            <h2>{planned ? `Food in ${monthName(d.month)}` : "Set your food budget"}</h2>
            {planned ? (
              <>
                <p className="muted">
                  {s.monthlyFood ? <>{showRange({ min: s.monthlyFoodMin, max: s.monthlyFood }, fmt)} for the month, shared out by day.</> : <><Link to="/setup">Set a monthly food budget</Link> to share it out over these weeks.</>} Only days in {monthOnly(d.month)} count here.
                </p>
                <ul className="lines">
                  {weeksIn(d.month, s.weekStart).map((w) => {
                    const months = weekMonths(w);
                    const days = months.find((m) => m.month === d.month)!.days;
                    const other = months.find((m) => m.month !== d.month);
                    const share = budgetInMonth(d, w, d.month);
                    const last = days[days.length - 1];
                    const notes = [
                      w === d.thisWeek && "This week", d.budgets[w] && "Set for this week",
                      other && `the other ${other.days.length === 1 ? "day counts" : `${other.days.length} days count`} towards ${monthOnly(other.month)}`,
                    ].filter(Boolean).join(", ");
                    return (
                      <li key={w}>
                        <span><Link to="/meals" search={{ week: w }}>{shortDate(days[0])}{days.length > 1 && ` to ${shortDate(last)}`}</Link>{notes && <small>{notes[0].toUpperCase() + notes.slice(1)}</small>}</span>
                        <span className="planned">{planned[w] ? `${fmt(planned[w])} planned` : "Nothing planned"}{share.max > 0 && <small>of {showRange(share, fmt)}</small>}</span>
                        <button className="link" onClick={() => setBudgetWeek(w)} aria-label={`Set the budget for the week of ${shortDate(w)}`}>Set</button>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (<>
            <p className="muted">Usually {showRange({ min: s.weeklyFoodMin, max: s.weeklyFood }, fmt)} a week. Change any week that will be different.</p>
            <ul className="lines">
              {weeks.map((w, i) => (
                <li key={w}>
                  <span>{i === 0 ? "This week" : i === 1 ? "Next week" : `${shortDate(w)} to ${shortDate(addDays(w, 6))}`}<small>{d.budgets[w] ? "Set for this week" : "Usual budget"}</small></span>
                  <span>{showRange(budgetFor(d, w), fmt)}</span>
                  <button className="link" onClick={() => setBudgetWeek(w)} aria-label={`Set the budget for the week of ${shortDate(w)}`}>Set</button>
                </li>
              ))}
            </ul>
            </>)}
            {budgetWeek && (
              <BudgetDialog key={budgetWeek} week={budgetWeek} value={budgetFor(d, budgetWeek)} own={!!d.budgets[budgetWeek]} period={s.foodPeriod} onClose={() => setBudgetWeek(null)} />
            )}
          </section>
          <section className="card">
            <h2>Bills each month</h2>
            <ul className="lines">
              {d.bills.map((b) => (
                <li key={b.id}>
                  <span>{b.name}</span><span>{fmt(b.amount)}</span>
                  <button className="link quiet" onClick={() => run(() => deleteBill({ data: { id: b.id } }))} aria-label={`Remove ${b.name}`}>Remove</button>
                </li>
              ))}
            </ul>
            <form className="row" onSubmit={onBill}>
              <input name="name" required maxLength={60} placeholder="Rent" aria-label="Bill name" />
              <input name="amount" required inputMode="decimal" placeholder="600" aria-label="Monthly amount" className="short" />
              <button className="secondary" disabled={busy}>Add bill</button>
            </form>
          </section>
          <section className="card">
            <h2>{goalLabel(s)}</h2>
            <p className="figure"><strong>{fmt(d.saved)}</strong> of {fmt(s.goalTarget)}</p>
            <Meter value={Math.min(d.saved, s.goalTarget)} max={s.goalTarget} label={`Saved for ${goalLabel(s)}`} />
            <p className="muted">
              {!s.goalTarget ? <Link to="/setup">Set a savings goal</Link> : toGo <= 0 ? "You've saved the full amount." : months ? `${fmt(toGo)} to go, about ${months} ${months === 1 ? "month" : "months"} at ${fmt(s.monthlySaving)} a month.` : `${fmt(toGo)} to go.`}
            </p>
            <form className="row" onSubmit={onSave}>
              <input name="amount" required inputMode="decimal" placeholder="20" aria-label="Amount saved" />
              <button className="secondary" disabled={busy}>Add to savings</button>
            </form>
            <ul className="lines">
              {d.savings.map((x) => (
                <li key={x.id}>
                  <span>{shortDate(x.date)}{x.week && <small>Left from the food budget</small>}</span><span>{fmt(x.amount)}</span>
                  <button className="link quiet" onClick={() => run(() => deleteSaving({ data: { id: x.id } }))} aria-label={`Remove ${fmt(x.amount)} saved on ${shortDate(x.date)}`}>Remove</button>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div>
          <section className="card">
            <h2>Spent in {monthName(d.month)}</h2>
            <p className="figure"><strong>{fmt(p.foodSpent)}</strong> of {fmt(p.food)} on groceries</p>
            <Meter value={p.foodSpent} max={p.food} label="Groceries this month" />
            {plannedFood > 0 && <p className="muted">The meals planned for {monthOnly(d.month)} come to {fmt(plannedFood)}.</p>}
            <p className="figure"><strong>{fmt(p.otherSpent)}</strong> of {fmt(Math.max(0, p.other))} on everything else</p>
            <Meter value={p.otherSpent} max={Math.max(0, p.other)} label="Other spending this month" />
          </section>
          <section className="card">
            <h2>Add spending</h2>
            <SpendForm today={d.today} />
            <ul className="lines">
              {d.expenses.map((x) => (
                <li key={x.id}>
                  <span>{x.note || x.category}<small>{shortDate(x.date)}{x.note && `, ${x.category}`}</small></span><span>{fmt(x.amount)}</span>
                  <button className="link quiet" onClick={() => run(() => deleteExpense({ data: { id: x.id } }))} aria-label={`Remove ${x.note || x.category} ${fmt(x.amount)}`}>Remove</button>
                </li>
              ))}
            </ul>
            {d.expenses.length === 0 && <p className="muted">Nothing logged for this month. Bills are already counted, so leave those out.</p>}
          </section>
        </div>
      </div>
    </main>
  );
}
