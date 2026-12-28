import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { BudgetDialog } from "../../components/BudgetFields";
import { RegularPayments } from "../../components/RegularPayments";
import { SpendForm } from "../../components/SpendForm";
import { useUndo } from "../../components/Undo";
import { CostBar, ErrorLine, Fold, Meter, toMinor, useRun } from "../../components/ui";
import { budgetFor, budgetInMonth, goalLabel, monthPlan, showRange } from "../../lib/budget";
import { money } from "../../lib/food";
import { loadPlanner } from "../../lib/load";
import { addDays, addMonths, monthName, monthOnly, shortDate, weekMonths, weeksIn } from "../../lib/plan";
import { addSaving, deleteExpense, deleteSaving, getMonthFood } from "../../server/planner";

export const Route = createFileRoute("/_authed/budget")({
  validateSearch: (s: Record<string, unknown>): { month?: string } => (typeof s.month === "string" ? { month: s.month } : {}),
  loaderDeps: ({ search }) => ({ month: search.month }),
  loader: async ({ deps }) => {
    const d = await loadPlanner(deps);
    return { ...d, food: await getMonthFood({ data: { month: d.month } }) };
  },
  head: () => ({ meta: [{ title: "Budget | Budget for Your Belly" }] }),
  component: Budget,
});

/** How many rows show before the rest are folded away. */
const FEW = 4;

function Budget() {
  const d = Route.useLoaderData();
  const { settings: s } = d;
  const { run, busy, error } = useRun();
  const offerUndo = useUndo();
  const fmt = (n: number) => money(n, s.currency);
  const p = monthPlan(d);
  const [budgetWeek, setBudgetWeek] = useState<string | null>(null);
  const weeks = [0, 7, 14, 21].map((n) => addDays(d.thisWeek, n));
  const byMonth = s.foodPeriod === "month";
  const foodWeeks = Object.values(d.food);
  const plannedFood = foodWeeks.reduce((n, x) => n + x.planned, 0);
  const foodCost = foodWeeks.reduce((n, x) => n + x.cost, 0);
  const stillPlanned = foodWeeks.reduce((n, x) => n + (x.shopped ? 0 : x.cost), 0);
  const emptyWeeks = foodWeeks.filter((x) => !x.shopped && !x.planned).length;
  const left = p.other + p.food - foodCost;
  const minus = (n: number) => (n < 0 ? `−${fmt(-n)}` : fmt(n));
  const tone = (cost: number, budget: number) => (!budget ? "" : cost > budget ? "is-over" : "is-under");
  const versus = (cost: number, budget: number) => (cost > budget ? `${fmt(cost - budget)} over` : cost < budget ? `${fmt(budget - cost)} under` : "On budget");
  const toGo = s.goalTarget - d.saved;
  const months = s.monthlySaving > 0 ? Math.ceil(toGo / s.monthlySaving) : 0;

  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (await run(() => addSaving({ data: { amount: toMinor(f.get("amount")) } }))) form.reset();
  }

  const spendRows = (rows: typeof d.expenses) => rows.length > 0 && (
    <ul className="lines">
      {rows.map((x) => (
        <li key={x.id}>
          <span>{x.note || x.category}<small>{shortDate(x.date)}{x.note && `, ${x.category}`}</small></span><span>{fmt(x.amount)}</span>
          <button className="link quiet" onClick={() => run(async () => offerUndo(`${x.note || x.category} removed`, await deleteExpense({ data: { id: x.id } })))} aria-label={`Remove ${x.note || x.category} ${fmt(x.amount)}`}>Remove</button>
        </li>
      ))}
    </ul>
  );
  const savingRows = (rows: typeof d.savings) => rows.length > 0 && (
    <ul className="lines">
      {rows.map((x) => (
        <li key={x.id}>
          <span>{shortDate(x.date)}{x.week && <small>Left from the food budget</small>}</span><span>{fmt(x.amount)}</span>
          <button className="link quiet" onClick={() => run(async () => offerUndo(`${fmt(x.amount)} removed from savings`, await deleteSaving({ data: { id: x.id } })))} aria-label={`Remove ${fmt(x.amount)} saved on ${shortDate(x.date)}`}>Remove</button>
        </li>
      ))}
    </ul>
  );

  return (
    <main className="page compact">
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
              <div><dt>Income</dt><dd>{fmt(p.income)}</dd></div>
              <div><dt>Regular costs</dt><dd>−{fmt(p.bills)}</dd></div>
              <div><dt>Food budget</dt><dd>−{fmt(p.food)}</dd></div>
              <div><dt>Saving</dt><dd>−{fmt(s.monthlySaving)}</dd></div>
              <div className="total"><dt>Everything else</dt><dd>{minus(p.other)}</dd></div>
            </dl>
            {foodCost > 0 && (
              <div className="actual">
                <div className="split">
                  <h3>Actual food cost</h3>
                  <p className={`figure ${tone(foodCost, p.food)}`}><strong>{fmt(foodCost)}</strong> {p.food > 0 && versus(foodCost, p.food)}</p>
                </div>
                {p.food > 0 && <CostBar cost={foodCost} budget={p.food} label="Actual food cost against the budget" text={`${fmt(foodCost)}, ${versus(foodCost, p.food)}`} />}
                <p className="muted small">
                  {[foodCost > stillPlanned && `${fmt(foodCost - stillPlanned)} spent`, stillPlanned > 0 && `${fmt(stillPlanned)} for planned meals with no shop logged`].filter(Boolean).join(", ")}.
                  {emptyWeeks > 0 && ` ${emptyWeeks === 1 ? "1 week has" : `${emptyWeeks} weeks have`} nothing planned.`}
                </p>
                <dl className="sum">
                  <div className="total"><dt>Everything else, after actual food</dt><dd className={left < 0 ? "is-over" : ""}>{minus(left)}</dd></div>
                </dl>
              </div>
            )}
            {!p.income ? <p className="muted">Add your income to see what's left for everything else.</p> : p.other < 0 && <p className="error">Your plan is {fmt(-p.other)} more than you earn. Lower the food or saving amount, or check your regular costs.</p>}
            <p><Link to="/setup">Change these amounts</Link></p>
          </section>
          <section className="card">
            <h2>{byMonth ? `Food in ${monthName(d.month)}` : "Set your food budget"}</h2>
            {byMonth ? (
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
                    const { cost, shopped } = d.food[w] ?? { cost: 0, shopped: false };
                    const compare = cost > 0 && share.max > 0;
                    const notes = [
                      w === d.thisWeek && "This week", d.budgets[w] && "Set for this week",
                      other && `${other.days.length} ${other.days.length === 1 ? "day" : "days"} in ${monthOnly(other.month)}`,
                    ].filter(Boolean).join(", ");
                    return (
                      <li key={w} className="food-week">
                        <span><Link to="/meals" search={{ week: w }}>{shortDate(days[0])}{days.length > 1 && ` to ${shortDate(last)}`}</Link>{notes && <small>{notes[0].toUpperCase() + notes.slice(1)}</small>}</span>
                        <span className="planned">{cost || shopped ? `${fmt(cost)} ${shopped ? "spent" : "planned"}` : "Nothing planned"}{compare && <strong className={tone(cost, share.max)}>{versus(cost, share.max)}</strong>}{share.max > 0 && <small>of {showRange(share, fmt)}</small>}</span>
                        <button className="link" onClick={() => setBudgetWeek(w)} aria-label={`Set the budget for the week of ${shortDate(w)}`}>Set</button>
                        {compare && <CostBar cost={cost} budget={share.max} label={`Food from ${shortDate(days[0])} against its budget`} text={versus(cost, share.max)} />}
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
          <RegularPayments kind="cost" bills={d.bills} month={d.month} today={d.today} currency={s.currency} />
        </div>
        <div>
          <section className="card">
            <h2>Spent in {monthName(d.month)}</h2>
            <p className="figure"><strong>{fmt(p.foodSpent)}</strong> of {fmt(p.food)} on groceries</p>
            <Meter value={p.foodSpent} max={p.food} label="Groceries this month" />
            {plannedFood > 0 && <p className="muted">The meals planned for {monthOnly(d.month)} come to {fmt(plannedFood)}.</p>}
            <p className="figure"><strong>{fmt(p.otherSpent)}</strong> of {fmt(Math.max(0, p.other))} on everything else</p>
            <Meter value={p.otherSpent} max={Math.max(0, p.other)} label="Other spending this month" />
            <h3>Add spending</h3>
            <SpendForm today={d.today} />
            {spendRows(d.expenses.slice(0, FEW))}
            {d.expenses.length > FEW && <Fold title={`${d.expenses.length - FEW} more this month`}>{spendRows(d.expenses.slice(FEW))}</Fold>}
            {d.expenses.length === 0 && <p className="muted">Nothing logged for this month. Regular costs are already counted, so leave those out.</p>}
          </section>
          <RegularPayments kind="income" bills={d.incomes} monthly={s.monthlyIncome} month={d.month} today={d.today} currency={s.currency} />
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
            {savingRows(d.savings.slice(0, FEW))}
            {d.savings.length > FEW && <Fold title="Earlier savings">{savingRows(d.savings.slice(FEW))}</Fold>}
          </section>
        </div>
      </div>
    </main>
  );
}
