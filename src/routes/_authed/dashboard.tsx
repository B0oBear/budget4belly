import { createFileRoute, Link } from "@tanstack/react-router";
import { SpendForm } from "../../components/SpendForm";
import { list, Meter } from "../../components/ui";
import { batches, mealKey } from "../../lib/advice";
import { nextDue, totalOf } from "../../lib/bills";
import { budgetFor, goalLabel, monthPlan, showRange } from "../../lib/budget";
import { money, shoppingList, shopTotal, SLOTS } from "../../lib/food";
import { loadPlanner } from "../../lib/load";
import { menuFor } from "../../lib/needs";
import { addDays, dayDate, dayName } from "../../lib/plan";

export const Route = createFileRoute("/_authed/dashboard")({
  loader: () => loadPlanner(),
  head: () => ({ meta: [{ title: "This week | Budget for Your Belly" }] }),
  component: Dashboard,
});

function Dashboard() {
  const d = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  const { settings: s } = d;
  const fmt = (n: number) => money(n, s.currency);
  const p = monthPlan(d);
  const next = nextDue(d.bills, d.today);
  const nextOn = next[0]?.date;
  const nextDay = nextOn && (nextOn === d.today ? "today" : nextOn === addDays(d.today, 1) ? "tomorrow" : `on ${nextOn < addDays(d.today, 7) ? dayName(nextOn) : dayDate(nextOn)}`);
  const menu = menuFor(d.needs, d.own, d.items);
  const budget = budgetFor(d, d.week);
  const have = new Set(Object.keys(d.marks).filter((i) => d.marks[i] === "have"));
  const planned = shopTotal(shoppingList(menu, d.meals.map((m) => m.recipeId), s.people, { currency: s.currency, prices: d.prices, base: d.base, items: d.items }, d.stock), have);
  const doubles = batches(d.meals, menu);
  const shopped = d.weekGroceries > 0;
  const food = shopped ? d.weekGroceries : planned;
  const toGo = s.goalTarget - d.saved;

  return (
    <main className="page">
      <h1>Hi, {user.name}</h1>
      <section className="card">
        <div className="split">
          <h2>{dayName(d.today)}'s meals</h2>
          <Link to="/meals">See the whole week</Link>
        </div>
        {d.meals.length === 0 ? (
          <p><Link to="/meals" className="button">Plan this week's meals</Link></p>
        ) : (
          <ul className="lines">
            {SLOTS.map((slot) => {
              const x = menu.get(d.meals.find((m) => m.date === d.today && m.slot === slot)?.recipeId ?? "");
              if (slot === "snack" && !x) return null;
              const from = doubles.get(mealKey({ date: d.today, slot }))?.from;
              return <li key={slot}><span><small className="cap">{slot}</small>{x?.name ?? "Nothing planned"}</span>{from ? <span className="muted">Leftovers from {dayName(from)}</span> : x?.mins && <span className="muted">{x.mins} min</span>}</li>;
            })}
          </ul>
        )}
      </section>
      <div className="trio">
        <section className="card">
          <h2>Food this week</h2>
          <p className="figure"><strong>{fmt(food)}</strong> {shopped ? "spent" : "planned"} of {showRange(budget, fmt)}</p>
          <Meter value={food} max={budget.max} from={budget.min} label="Food this week" />
          <p><Link to="/shopping">{shopped ? "Shopping list" : "Go shopping"}</Link></p>
        </section>
        <section className="card">
          <h2>Left to spend this month</h2>
          <p className="figure"><strong>{!s.monthlyIncome ? fmt(0) : p.otherLeft < 0 ? `−${fmt(-p.otherLeft)}` : fmt(p.otherLeft)}</strong> after regular costs, food and saving</p>
          <Meter value={p.otherSpent} max={Math.max(0, p.other)} label="Spending this month apart from groceries" />
          {nextDay && <p className="muted">Next: {list(next.map((x) => x.bill.name))}, {fmt(totalOf(next))} {nextDay}</p>}
          <p>{s.monthlyIncome ? <Link to="/budget">See the budget</Link> : <Link to="/setup">Add your income to work this out</Link>}</p>
        </section>
        <section className="card">
          <h2>{goalLabel(s)}</h2>
          <p className="figure"><strong>{fmt(d.saved)}</strong> of {fmt(s.goalTarget)}</p>
          <Meter value={Math.min(d.saved, s.goalTarget)} max={s.goalTarget} label={`Saved for ${goalLabel(s)}`} />
          <p className="muted">{!s.goalTarget ? <Link to="/setup">Set a savings goal</Link> : toGo > 0 ? `${fmt(toGo)} to go` : "You've saved the full amount."}</p>
        </section>
      </div>
      <section className="card">
        <h2>Add spending</h2>
        <SpendForm today={d.today} />
      </section>
    </main>
  );
}
