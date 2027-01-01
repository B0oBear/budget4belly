import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { BudgetDialog } from "../../components/BudgetFields";
import { Dialog } from "../../components/Dialog";
import { Ledger, Line, type LedgerRow } from "../../components/Ledger";
import { PaymentLines, RegularPayments } from "../../components/RegularPayments";
import { AddSpending } from "../../components/SpendForm";
import { useUndo } from "../../components/Undo";
import { CostBar, ErrorLine, Fold, list, Meter, SpendBar, toMinor, useRun } from "../../components/ui";
import { allPayments, totalOf } from "../../lib/bills";
import { budgetFor, budgetInMonth, goalLabel, monthPlan, showRange } from "../../lib/budget";
import { money } from "../../lib/food";
import { householdCost } from "../../lib/kitchen";
import { loadBudget } from "../../lib/load";
import { addMonths, dayDate, monthName, monthOf, monthOnly, shortDate, weekMonths, weeksIn } from "../../lib/plan";
import { addSaving, deleteExpense, deleteSaving } from "../../server/planner";

type Tab = "regular" | "savings";
const TABS: { tab?: Tab; name: string }[] = [{ name: "This month" }, { tab: "regular", name: "Regular" }, { tab: "savings", name: "Savings" }];

export const Route = createFileRoute("/_authed/budget")({
  validateSearch: (s: Record<string, unknown>): { month?: string; tab?: Tab } => ({
    ...(typeof s.month === "string" && { month: s.month }),
    ...((s.tab === "regular" || s.tab === "savings") && { tab: s.tab }),
  }),
  loaderDeps: ({ search }) => ({ month: search.month }),
  loader: ({ context, deps }) => loadBudget(context.user.id, deps),
  head: () => ({ meta: [{ title: "Budget | Budget for Your Belly" }] }),
  component: Budget,
});
type Data = Awaited<ReturnType<typeof loadBudget>>;
type Fmt = (n: number) => string;

function Budget() {
  const d = Route.useLoaderData();
  const { month, tab } = Route.useSearch();
  const { settings: s } = d;
  const fmt = (n: number) => money(n, s.currency);
  return (
    <main className="page compact">
      <div className="split">
        <h1>Budget</h1>
        <div className="month-nav">
          <Link to="/budget" search={{ month: addMonths(d.month, -1), tab }} aria-label="Previous month">‹</Link>
          <strong>{monthName(d.month)}</strong>
          <Link to="/budget" search={{ month: addMonths(d.month, 1), tab }} aria-label="Next month">›</Link>
        </div>
      </div>
      <nav className="segments" aria-label="Budget">
        {TABS.map((t) => (
          <Link key={t.name} to="/budget" search={{ month, tab: t.tab }} resetScroll={false} activeProps={{}} className={t.tab === tab ? "active" : ""} aria-current={t.tab === tab ? "page" : undefined}>{t.name}</Link>
        ))}
      </nav>
      {tab === "regular" ? <RegularPayments bills={d.bills} incomes={d.incomes} monthly={s.monthlyIncome} month={d.month} today={d.today} fmt={fmt} />
        : tab === "savings" ? <Savings d={d} fmt={fmt} />
        : <ThisMonth d={d} fmt={fmt} />}
    </main>
  );
}

function ThisMonth({ d, fmt }: { d: Data; fmt: Fmt }) {
  const { settings: s } = d;
  const { run, error } = useRun();
  const offerUndo = useUndo();
  const [budgetWeek, setBudgetWeek] = useState<string | null>(null);
  const p = monthPlan(d);
  const minus = (n: number) => (n < 0 ? `−${fmt(-n)}` : fmt(n));
  const versus = (cost: number, budget: number) => (cost > budget ? `${fmt(cost - budget)} over` : cost < budget ? `${fmt(budget - cost)} under` : "On budget");
  const tone = (cost: number, budget: number) => (cost > budget ? "is-over" as const : "is-under" as const);
  // without an income there's nothing to work it out from
  const left = p.income ? p.otherLeft : 0;
  const toSave = s.monthlySaving - Math.max(0, savedIn(d));

  const spending = (rows: Data["expenses"]) => (
    <ul className="lines">
      {rows.map((x) => {
        const name = x.note || x.category;
        return (
          <Line
            key={x.id} name={name} note={`${shortDate(x.date)}${x.note && `, ${x.category}`}`} amount={fmt(x.amount)} more={`Change ${name} ${fmt(x.amount)}`}
            actions={[{ label: "Remove", run: () => run(async () => offerUndo(`${name} removed`, await deleteExpense({ data: { id: x.id } }))) }]}
          />
        );
      })}
    </ul>
  );
  const others = d.expenses.filter((x) => x.category !== "Groceries");
  const shops = d.expenses.filter((x) => x.category === "Groceries");

  const foodWeeks = Object.values(d.food);
  const toShop = foodWeeks.reduce((n, x) => n + (x.shopped ? 0 : x.cost), 0);
  const empty = foodWeeks.filter((x) => !x.shopped && !x.planned).length;
  const food = (
    <>
      <p className="muted">
        {[p.foodCost > toShop && `${fmt(p.foodCost - toShop)} spent`, toShop > 0 && `${fmt(toShop)} planned`].filter(Boolean).join(" and ") || "Nothing spent or planned"}
        {p.food > 0 && ` of ${s.foodPeriod === "month" ? showRange({ min: s.monthlyFoodMin, max: s.monthlyFood }, fmt) : fmt(p.food)}`}.
        {s.foodPeriod === "week" && s.weeklyFood > 0 && ` Usually ${showRange({ min: s.weeklyFoodMin, max: s.weeklyFood }, fmt)} a week.`}
        {empty > 0 && ` ${empty === 1 ? "1 week has" : `${empty} weeks have`} nothing planned.`}
        {` Only days in ${monthOnly(d.month)} count.`}
      </p>
      {!p.food && <p><Link to="/setup">Set a food budget</Link></p>}
      <ul className="lines">
        {weeksIn(d.month, s.weekStart).map((w) => {
          const months = weekMonths(w);
          const days = months.find((m) => m.month === d.month)!.days;
          const other = months.find((m) => m.month !== d.month);
          const share = budgetInMonth(d, w, d.month);
          const { cost, shopped } = d.food[w] ?? { cost: 0, shopped: false };
          const compare = cost > 0 && share.max > 0;
          const notes = [
            w === d.thisWeek && "this week", cost || shopped ? (shopped ? "spent" : "planned") : "nothing planned", d.budgets[w] && "own budget",
            other && `${other.days.length} ${other.days.length === 1 ? "day" : "days"} in ${monthOnly(other.month)}`,
          ].filter(Boolean).join(", ");
          return (
            <Line
              key={w} more={`Set the budget for the week of ${shortDate(w)}`} onMore={() => setBudgetWeek(w)}
              name={<Link to="/meals" search={{ week: w }}>{shortDate(days[0])}{days.length > 1 && ` to ${shortDate(days[days.length - 1])}`}</Link>}
              note={<span>{notes[0].toUpperCase() + notes.slice(1)}</span>}
              amount={compare ? <>{fmt(cost)}<strong className={tone(cost, share.max)}>{versus(cost, share.max)}</strong></> : cost > 0 || !share.max ? fmt(cost) : `${showRange(share, fmt)} budget`}
            >
              {compare && <CostBar cost={cost} budget={share.max} label={`Food from ${shortDate(days[0])} against its budget`} text={versus(cost, share.max)} />}
            </Line>
          );
        })}
      </ul>
      {shops.length > 0 && <Fold title={`Shops logged (${shops.length})`}>{spending(shops)}</Fold>}
    </>
  );

  const due = allPayments(d.bills, d.month);
  const ahead = due.filter((x) => x.date && x.date >= d.today);
  const undated = due.filter((x) => !x.date);
  const next = ahead.find((x) => !x.skipped);
  const payments = (rows: typeof due) => <PaymentLines rows={rows} month={d.month} today={d.today} fmt={fmt} />;

  const rows: LedgerRow[] = [
    {
      id: "spent", title: "Spent so far", amount: fmt(p.otherSpent),
      note: others.length === 0 ? "Nothing logged yet" : others.length === 1 ? others[0].note || others[0].category : `${others.length} things, the last was ${others[0].note || others[0].category}`,
      body: others.length ? spending(others) : <p className="muted">Add what you spend on anything but regular costs, which are already counted.</p>,
    },
    {
      id: "food", title: "Food", amount: fmt(p.foodCost), body: food,
      tone: p.food > 0 && p.foodCost > 0 ? tone(p.foodCost, p.food) : undefined,
      note: !p.food ? "No budget set" : !p.foodCost ? `${fmt(p.food)} to spend` : p.foodOver ? `${fmt(p.foodOver)} over ${fmt(p.food)}` : p.foodCost === p.food ? "On budget" : `${versus(p.foodCost, p.food)}${d.month < monthOf(d.today) ? "" : " so far"}`,
    },
    {
      id: "bills", title: "Bills to come", amount: fmt(totalOf(ahead)),
      note: next ? `Next is ${list(ahead.filter((x) => x.date === next.date && !x.skipped).map((x) => x.bill.name))}, ${next.date === d.today ? "today" : dayDate(next.date!)}` : undated.length ? "Some have no date set" : "Nothing left to pay",
      body: (
        <>
          {ahead.length > 0 ? payments(ahead) : <p className="muted">{d.bills.length ? `Nothing else is due in ${monthOnly(d.month)}.` : "You haven't added any regular costs."}</p>}
          {undated.length > 0 && <><h3>No date set</h3>{payments(undated)}</>}
          <p><Link to="/budget" search={{ month: d.month, tab: "regular" }}>See all regular costs</Link></p>
        </>
      ),
    },
    {
      id: "sum", title: "How it adds up", note: "Income, less costs, food and savings", amount: minus(left),
      body: (
        <>
          <dl className="sum">
            <div><dt>Income</dt><dd>{fmt(p.income)}</dd></div>
            <div><dt>Regular costs</dt><dd>−{fmt(p.bills)}</dd></div>
            <div><dt>Food budget</dt><dd>−{fmt(p.food)}</dd></div>
            <div><dt>{p.saved < 0 ? "Taken out of savings" : "Added to savings"}</dt><dd>{p.saved < 0 ? "+" : "−"}{fmt(Math.abs(p.saved))}</dd></div>
            <div><dt>Spent so far</dt><dd>−{fmt(p.otherSpent)}</dd></div>
            {p.foodOver > 0 && <div className="is-over"><dt>{p.food ? "Food over budget" : "Food"}</dt><dd>−{fmt(p.foodOver)}</dd></div>}
            {p.income > 0 && <div className="total"><dt>Left to spend</dt><dd>{minus(left)}</dd></div>}
          </dl>
          <p><Link to="/setup">Change these amounts</Link></p>
        </>
      ),
    },
  ];

  const household = householdCost(d.kitchen, d.log);
  const spentText = `${fmt(p.otherSpent)} spent of ${fmt(Math.max(0, p.other))}`;
  const overText = p.food ? `food is ${fmt(p.foodOver)} over` : `food comes to ${fmt(p.foodOver)}`;
  return (
    <>
      <ErrorLine error={error} />
      <Ledger
        rows={rows} start="food"
        top={
          <section className="card headline">
            <h2>Left to spend</h2>
            <p className={`big ${left < 0 ? "is-over" : p.income ? "is-under" : ""}`}>{minus(left)}</p>
            {p.income > 0 ? (
              <>
                <SpendBar spent={p.otherSpent} foodOver={p.foodOver} max={p.other} text={`${spentText}${p.foodOver > 0 ? `, and ${overText}` : ""}`} />
                <p className="muted">{spentText}{p.foodOver > 0 && <>, and <strong className="is-over">{overText}</strong></>}.</p>
                {d.month === d.today.slice(0, 7) && toSave > 0 && <p className="muted">You aim to save {fmt(toSave)}{p.saved > 0 && " more"} this month. It comes off when you <Link to="/budget" search={{ month: d.month, tab: "savings" }}>add it to savings</Link>.</p>}
                {p.other < 0 && <p className="error">Your regular costs, food and savings come to {fmt(-p.other)} more than you earn. Lower the food budget, save less or check your regular costs.</p>}
              </>
            ) : <p><Link to="/setup">Add your income to work this out</Link></p>}
            <AddSpending today={d.today} />
          </section>
        }
      />
      {household.total > 0 && (
        <p className="muted">Things like toilet roll and cleaning products cost you about {fmt(household.total)} a month, going by <Link to="/kitchen">your kitchen</Link>. It's only an estimate, so it doesn't change what's left to spend.</p>
      )}
      {budgetWeek && (
        <BudgetDialog key={budgetWeek} week={budgetWeek} value={budgetFor(d, budgetWeek)} own={!!d.budgets[budgetWeek]} period={s.foodPeriod} onClose={() => setBudgetWeek(null)} />
      )}
    </>
  );
}

/** What went into savings in the month on show, less what came out, with any food leftovers. */
const savedIn = (d: Data) => d.monthSavings.reduce((n, x) => n + x.amount, 0);

function Savings({ d, fmt }: { d: Data; fmt: Fmt }) {
  const { settings: s } = d;
  const { run, busy, error } = useRun();
  const offerUndo = useUndo();
  const [moving, setMoving] = useState<"in" | "out" | null>(null);
  const out = moving === "out";
  const title = out ? "Take out of savings" : "Add to savings";
  const signed = (n: number) => `${n < 0 ? "−" : "+"}${fmt(Math.abs(n))}`;
  const inMonth = savedIn(d);
  const toGo = s.goalTarget - d.saved;
  const months = s.monthlySaving > 0 ? Math.ceil(toGo / s.monthlySaving) : 0;
  return (
    <>
      {!moving && <ErrorLine error={error} />}
      <div className="columns">
        <section className="card headline">
          <h2>{goalLabel(s)}</h2>
          <p className="big">{d.saved < 0 && "−"}{fmt(Math.abs(d.saved))}</p>
          {s.goalTarget > 0 && <Meter value={Math.min(d.saved, s.goalTarget)} max={s.goalTarget} label={`Saved for ${goalLabel(s)}`} />}
          <p className="muted">
            {!s.goalTarget ? <Link to="/setup">Set a savings goal</Link> : toGo <= 0 ? `You've saved the full ${fmt(s.goalTarget)}.` : `${fmt(toGo)} to go of ${fmt(s.goalTarget)}${months ? `, about ${months} ${months === 1 ? "month" : "months"} at ${fmt(s.monthlySaving)} a month` : ""}.`}
          </p>
          <p className="muted">
            {inMonth < 0 ? `${fmt(-inMonth)} taken out` : `${fmt(inMonth)} saved`} in {monthOnly(d.month)}{s.monthlySaving > 0 && `. You aim to save ${fmt(s.monthlySaving)} a month`}.
          </p>
          <div className="row">
            <button onClick={() => setMoving("in")}>Add money</button>
            {d.saved > 0 && <button className="secondary" onClick={() => setMoving("out")}>Take money out</button>}
          </div>
        </section>
        <section className="card">
          <h2>In and out</h2>
          {d.savings.length === 0 ? <p className="muted">Nothing yet.</p> : (
            <ul className="lines">
              {d.savings.map((x) => (
                <Line
                  key={x.id} name={x.note || (x.week ? "Left from the food budget" : x.amount < 0 ? "Taken out" : "Added")} note={shortDate(x.date)} amount={signed(x.amount)}
                  more={`Change ${signed(x.amount)} on ${shortDate(x.date)}`}
                  actions={[{ label: "Delete", run: () => run(async () => offerUndo(`${signed(x.amount)} deleted`, await deleteSaving({ data: { id: x.id } }))) }]}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
      {moving && (
        <Dialog label={title} onClose={() => setMoving(null)}>
          {(close) => (
            <form
              className="form"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                if (await run(() => addSaving({ data: { amount: toMinor(f.get("amount")), out, note: f.get("note"), date: f.get("date") } }))) close();
              }}
            >
              <div className="split">
                <h2>{title}</h2>
                <button type="button" className="link" onClick={close}>Close</button>
              </div>
              <label>Amount<input name="amount" required inputMode="decimal" placeholder="20" /></label>
              <label>Reason (optional)<input name="note" maxLength={100} placeholder={out ? "Replace washing machine" : "Bonus this month"} /></label>
              <label>
                Date
                <input name="date" type="date" required defaultValue={d.today} />
                <small>{out ? "It goes back into that month's money left to spend, so add what you buy with it as spending." : "It comes off that month's money left to spend. For savings you already had, pick a date in an earlier month."}</small>
              </label>
              <ErrorLine error={error} />
              <div className="row"><button disabled={busy}>{busy ? "Saving…" : title}</button></div>
            </form>
          )}
        </Dialog>
      )}
    </>
  );
}
