import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { Dialog } from "../../components/Dialog";
import { MealDialog } from "../../components/MealDialog";
import { SpendForm } from "../../components/SpendForm";
import { list, Meter } from "../../components/ui";
import { batches, mealKey } from "../../lib/advice";
import { nextDue, totalOf } from "../../lib/bills";
import { budgetFor, goalLabel, monthPlan, showRange } from "../../lib/budget";
import { costPerPerson, MAIN_SLOTS, money, shoppingList, shopTotal, type Slot } from "../../lib/food";
import { loadPlanner, plannedWeek } from "../../lib/load";
import { menuFor } from "../../lib/needs";
import { addDays, dayDate, dayName, monthOnly } from "../../lib/plan";

export const Route = createFileRoute("/_authed/dashboard")({
  loader: () => loadPlanner(),
  head: () => ({ meta: [{ title: "This week | Budget for Your Belly" }] }),
  component: Dashboard,
});

function Dashboard() {
  const d = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  const { settings: s } = d;
  const [open, setOpen] = useState<{ slot: Slot; swap?: boolean } | null>(null);
  const [spending, setSpending] = useState(false);
  const fmt = (n: number) => money(n, s.currency);
  const p = monthPlan(d);
  const next = nextDue(d.bills, d.today);
  const nextOn = next[0]?.date;
  const nextDay = nextOn && (nextOn === d.today ? "today" : nextOn === addDays(d.today, 1) ? "tomorrow" : `on ${nextOn < addDays(d.today, 7) ? dayName(nextOn) : dayDate(nextOn)}`);
  const menu = useMemo(() => menuFor(d.needs, d.own, d.items, d.ratings), [d]);
  const w = useMemo(() => plannedWeek(d, menu), [d, menu]);
  const budget = budgetFor(d, d.week);
  const items = shoppingList(menu, d.meals.map((m) => m.recipeId), w.people * w.size, w.pricing, d.stock);
  const planned = shopTotal(items, w.have);
  const toBuy = items.filter((i) => i.packs > 0 && !w.have.has(i.ing.id) && d.marks[i.ing.id] !== "bought").length;
  const doubles = batches(d.meals, menu);
  const shopped = d.weekGroceries > 0;
  const food = shopped ? d.weekGroceries : planned;
  const toGo = s.goalTarget - d.saved;
  const mealAt = (slot: Slot) => menu.get(d.meals.find((m) => m.date === d.today && m.slot === slot)?.recipeId ?? "");
  const leftoverFrom = (slot: Slot) => doubles.get(mealKey({ date: d.today, slot }))?.from;
  const dinner = mealAt("dinner");
  const dinnerFrom = leftoverFrom("dinner");
  const gaps = MAIN_SLOTS.length * 7 - d.meals.filter((m) => m.slot !== "snack").length;

  const jobs: { key: string; link: ReactNode; about: string }[] = [
    !user.hasRecoveryCode && { key: "code", link: <Link to="/profile">Get a recovery code</Link>, about: "So you can get back in if you forget your password" },
    !s.eaters && { key: "eaters", link: <Link to="/setup">Say who you're feeding</Link>, about: "So portions match everyone's daily calories" },
    d.meals.length > 0 && gaps > 0 && { key: "gaps", link: <Link to="/meals">Fill the gaps in this week</Link>, about: `${gaps} ${gaps === 1 ? "meal" : "meals"} to choose` },
    !shopped && toBuy > 0 && { key: "shop", link: <Link to="/shopping">Do the weekly shop</Link>, about: `${toBuy} ${toBuy === 1 ? "item" : "items"} to buy, about ${fmt(planned)} in all` },
    !!nextDay && { key: "bill", link: <Link to="/budget">{list(next.map((x) => x.bill.name))}, {fmt(totalOf(next))}</Link>, about: `Due ${nextDay}` },
  ].filter((x) => !!x);

  return (
    <main className="page">
      <div className="split">
        <h1>Hi, {user.name}</h1>
        <button onClick={() => setSpending(true)}>Add spending</button>
      </div>
      <div className="lead-row">
        <section className="card tonight">
          {d.meals.length === 0 ? (
            <>
              <h2>No meals planned yet</h2>
              <p>Get seven days of meals that fit your budget and your food needs.</p>
              <p><Link to="/meals" className="button">Plan this week's meals</Link></p>
            </>
          ) : (
            <>
              <p className="muted">{dayName(d.today)}'s dinner{dinner?.mins && !dinnerFrom && `, ${dinner.mins} min`}</p>
              <h2>{dinner?.name ?? "Nothing planned"}</h2>
              {dinner && <p>{dinnerFrom ? `Leftovers from ${dayName(dinnerFrom)}, so just reheat it.` : `About ${fmt(costPerPerson(dinner, w.pricing, w.size))} each.`}</p>}
              <div className="row">
                {dinner ? (
                  <>
                    <button onClick={() => setOpen({ slot: "dinner" })}>Open the recipe</button>
                    <button className="secondary" onClick={() => setOpen({ slot: "dinner", swap: true })}>Swap it</button>
                  </>
                ) : <button onClick={() => setOpen({ slot: "dinner" })}>Choose a dinner</button>}
              </div>
              <div className="also">
                {(["breakfast", "lunch", "snack"] as const).map((slot) => {
                  const x = mealAt(slot);
                  const from = leftoverFrom(slot);
                  return (
                    <button key={slot} className="row-button" onClick={() => setOpen({ slot })}>
                      <small className="cap">{slot}</small>{x?.name ?? (slot === "snack" ? "Add a snack" : "Add a meal")}
                      {from ? <small>Leftovers from {dayName(from)}</small> : x?.mins && <small>{x.mins} min</small>}
                    </button>
                  );
                })}
              </div>
              <p><Link to="/meals">See the whole week</Link></p>
            </>
          )}
        </section>
        <section className="card">
          <h2>Next up</h2>
          {jobs.length === 0 ? <p className="muted">Nothing to do right now.</p> : (
            <ul className="lines">{jobs.map((j) => <li key={j.key}><span>{j.link}<small>{j.about}</small></span></li>)}</ul>
          )}
        </section>
      </div>
      <div className="trio">
        <section className="card">
          <h2>Food this week</h2>
          <p className="figure"><strong>{fmt(food)}</strong> {shopped ? "spent" : "planned"} of {showRange(budget, fmt)}</p>
          <Meter value={food} max={budget.max} from={budget.min} label="Food this week" />
        </section>
        <section className="card">
          <h2>Left to spend in {monthOnly(d.month)}</h2>
          <p className="figure"><strong>{!p.income ? fmt(0) : p.otherLeft < 0 ? `−${fmt(-p.otherLeft)}` : fmt(p.otherLeft)}</strong> after regular costs, food and saving</p>
          <Meter value={p.otherSpent} max={Math.max(0, p.other)} label="Spending this month apart from groceries" />
          <p>{p.income ? <Link to="/budget">See the budget</Link> : <Link to="/setup">Add your income to work this out</Link>}</p>
        </section>
        <section className="card">
          <h2>{goalLabel(s)}</h2>
          <p className="figure"><strong>{fmt(d.saved)}</strong> of {fmt(s.goalTarget)}</p>
          <Meter value={Math.min(d.saved, s.goalTarget)} max={s.goalTarget} label={`Saved for ${goalLabel(s)}`} />
          <p className="muted">{!s.goalTarget ? <Link to="/setup">Set a savings goal</Link> : toGo > 0 ? `${fmt(toGo)} to go` : "You've saved the full amount."}</p>
        </section>
      </div>
      {open && <MealDialog key={`${open.slot} ${open.swap}`} d={d} date={d.today} {...open} onClose={() => setOpen(null)} />}
      {spending && (
        <Dialog label="Add spending" onClose={() => setSpending(false)}>
          {(close) => (
            <div className="stack">
              <div className="split">
                <h2>Add spending</h2>
                <button className="link" onClick={close}>Close</button>
              </div>
              <SpendForm today={d.today} onAdded={close} />
            </div>
          )}
        </Dialog>
      )}
    </main>
  );
}
