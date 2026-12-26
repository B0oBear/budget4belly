import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ExportList } from "../../components/ExportList";
import { LabelNote } from "../../components/LabelNote";
import { PriceCredit } from "../../components/PriceCredit";
import { ErrorLine, fromMinor, Meter, toMinor, useRun } from "../../components/ui";
import { WeekNav, weekSearch } from "../../components/WeekNav";
import { priceNote } from "../../lib/basePrice";
import { AISLES, amount, isCustom, money, shoppingList, shopTotal, type ShopItem, unpriced } from "../../lib/food";
import { budgetFor, goalLabel, showRange } from "../../lib/budget";
import { takeAway } from "../../lib/exportList";
import { loadPlanner } from "../../lib/load";
import { menuFor, mustCheckLabels } from "../../lib/needs";
import { addDays, monthOnly, shortDate, weekMonths } from "../../lib/plan";
import { addSaving, dropStock, logShop, markItem, setPrice } from "../../server/planner";
import { addTodo, deleteTodo, toggleTodo } from "../../server/todos";

export const Route = createFileRoute("/_authed/shopping")({
  validateSearch: weekSearch,
  loaderDeps: ({ search }) => ({ week: search.week }),
  loader: ({ deps }) => loadPlanner(deps),
  head: () => ({ meta: [{ title: "Shopping | Budget for Your Belly" }] }),
  component: Shopping,
});

function Shopping() {
  const d = Route.useLoaderData();
  const { settings: s, week } = d;
  const { run, busy, error } = useRun();
  const [editing, setEditing] = useState<string | null>(null);
  const fmt = (n: number) => money(n, s.currency);
  const pricing = { currency: s.currency, prices: d.prices, base: d.base, items: d.items };
  const items = shoppingList(menuFor(d.needs, d.own, d.items), d.meals.map((m) => m.recipeId), s.people, pricing, d.stock);
  const have = new Set(Object.keys(d.marks).filter((i) => d.marks[i] === "have"));
  const total = shopTotal(items, have);
  const toBuy = items.filter((i) => !have.has(i.ing.id) && i.packs > 0);
  const home = items.filter((i) => have.has(i.ing.id) || i.packs === 0);
  const bought = toBuy.filter((i) => d.marks[i.ing.id] === "bought");
  const noPrice = unpriced(toBuy.map((i) => i.ing.id), pricing);
  const toExport = takeAway({
    title: `Shopping list, ${shortDate(week)} to ${shortDate(addDays(week, 6))}`,
    items: toBuy.filter((i) => d.marks[i.ing.id] !== "bought"),
    extras: d.extras.filter((t) => !t.done).map((t) => t.title),
    noPrice: noPrice.filter((id) => d.marks[id] !== "bought"),
    checkLabels: mustCheckLabels(d.needs),
    fmt,
  });
  const budget = budgetFor(d, week);
  const left = budget.max - d.weekGroceries;
  const months = weekMonths(week);
  const mark = (item: string, state: "bought" | "have" | null) => run(() => markItem({ data: { week, item, state } }));

  async function onLog(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = new FormData(e.currentTarget).get("amount");
    await run(() => logShop({ data: { week, amount: toMinor(value) } }));
  }
  async function onExtra(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const title = new FormData(form).get("title");
    if (await run(() => addTodo({ data: { title } }))) form.reset();
  }

  const line = (i: ShopItem) => {
    const { id, name, pack, unit } = i.ing;
    const custom = isCustom(id);
    // abroad, a UK price is only a starting point
    const note = d.prices[id] !== undefined ? "your price" : priceNote(s.currency === "GBP" ? d.base[id] : undefined);
    const per = custom ? (unit ? `${pack}${unit}` : "one") : "one pack";
    return (
      <li key={id} className={d.marks[id] === "bought" ? "done" : ""}>
        <label>
          <input type="checkbox" checked={d.marks[id] === "bought"} onChange={(e) => mark(id, e.target.checked ? "bought" : null)} />
          <span>{name}<small>{custom ? amount(i.need, unit) : `${i.packs} × ${amount(pack, unit)}, uses ${amount(i.need, unit)}${i.stock ? `, with ${amount(i.stock, unit)} left from last week` : ""}. Price: ${note}`}</small></span>
        </label>
        {editing === id ? (
          <form
            className="row price"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = String(new FormData(e.currentTarget).get("price") ?? "").trim();
              if (await run(() => setPrice({ data: { item: id, price: v ? toMinor(v) : null } }))) setEditing(null);
            }}
          >
            <input name="price" inputMode="decimal" autoFocus defaultValue={noPrice.includes(id) ? "" : fromMinor(i.each)} aria-label={`Price of ${per} of ${name}. Leave empty to ${custom ? "clear it" : "go back to ours"}.`} />
            {custom && <small>{unit ? `per ${per}` : "each"}</small>}
            <button className="small" disabled={busy}>Save</button>
          </form>
        ) : (
          <button className="link" onClick={() => setEditing(id)} aria-label={noPrice.includes(id) ? `Add a price for ${name}` : `${name} ${fmt(i.cost)}. Change the price`}>{noPrice.includes(id) ? "Add price" : fmt(i.cost)}</button>
        )}
        <button className="link quiet" onClick={() => mark(id, "have")} aria-label={`I already have ${name}`}>Have it</button>
      </li>
    );
  };

  return (
    <main className="page medium">
      <div className="split">
        <h1>Shopping</h1>
        <WeekNav week={week} thisWeek={d.thisWeek} to="/shopping" />
      </div>
      <ErrorLine error={error} />
      {items.length === 0 ? (
        <section className="card">
          <p>There are no meals planned for this week, so there's nothing to buy.</p>
          <p><Link to="/meals" search={{ week }} className="button">Plan the meals</Link></p>
        </section>
      ) : (
        <>
          <section className="card">
            <p className="figure"><strong>{fmt(total)}</strong> of {showRange(budget, fmt)} food budget</p>
            <Meter value={total} max={budget.max} from={budget.min} label="Shopping list against food budget" />
            <p className="muted">{bought.length} of {toBuy.length} in the trolley. Tap a price to change it to what your shop charges.</p>
            {noPrice.length > 0 && <p>The total doesn't count {noPrice.length} {noPrice.length === 1 ? "item" : "items"} with no price yet.</p>}
          </section>
          <ExportList key={week} list={toExport} week={week} />
          <LabelNote needs={d.needs} />
          {AISLES.map((aisle) => {
            const here = toBuy.filter((i) => i.ing.aisle === aisle);
            return here.length > 0 && (
              <section key={aisle}>
                <h2>{aisle}</h2>
                <ul className="lines">{here.map(line)}</ul>
              </section>
            );
          })}
          {home.length > 0 && (
            <section>
              <h2>Already at home</h2>
              <ul className="lines">
                {home.map((i) => (
                  <li key={i.ing.id}>
                    <span>{i.ing.name}<small>uses {amount(i.need, i.ing.unit)}{!have.has(i.ing.id) && ` of the ${amount(i.stock, i.ing.unit)} left from last week`}</small></span>
                    <button className="link" aria-label={`Need to buy ${i.ing.name}`} onClick={() => (have.has(i.ing.id) ? mark(i.ing.id, null) : run(() => dropStock({ data: { week, item: i.ing.id } })))}>Need to buy</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {items.length > 0 && <PriceCredit base={d.base} />}
      <section>
        <h2>Anything else</h2>
        <ul className="lines">
          {d.extras.map((t) => (
            <li key={t.id} className={t.done ? "done" : ""}>
              <label>
                <input type="checkbox" checked={t.done} onChange={() => run(() => toggleTodo({ data: { id: t.id } }))} />
                <span>{t.title}</span>
              </label>
              <button className="link quiet" onClick={() => run(() => deleteTodo({ data: { id: t.id } }))} aria-label={`Remove ${t.title}`}>Remove</button>
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={onExtra}>
          <input name="title" required maxLength={100} aria-label="Extra item" placeholder="Washing-up liquid" />
          <button className="secondary" disabled={busy}>Add item</button>
        </form>
        {items.length === 0 && toExport.aisles.length > 0 && <ExportList key={week} list={toExport} week={week} />}
      </section>
      <section className="card">
        <h2>After the shop</h2>
        {d.weekGroceries > 0 && (
          <p>
            You've spent {fmt(d.weekGroceries)} on groceries this week{budget.max > 0 && `, ${left >= 0 ? `${fmt(left)} under` : `${fmt(-left)} over`} budget`}.
          </p>
        )}
        {d.weekGroceries > 0 && left > 0 && (d.weekBanked ? (
          <p className="muted">You've already moved this week's leftover to {goalLabel(s)}.</p>
        ) : (
          <p><button disabled={busy} onClick={() => run(() => addSaving({ data: { amount: left, week } }))}>Move {fmt(left)} to {goalLabel(s)}</button></p>
        ))}
        <form className="row" onSubmit={onLog}>
          <label className="grow">
            {d.weekGroceries > 0 ? "Add another receipt" : "What did the shop cost?"}
            <input name="amount" inputMode="decimal" required placeholder={fromMinor(total)} />
          </label>
          <button className={d.weekGroceries > 0 ? "secondary" : ""} disabled={busy}>Log the shop</button>
        </form>
        {s.foodPeriod === "month" && months.length > 1 && <p className="muted small">This week is in two months, so we'll split the cost between {monthOnly(months[0].month)} and {monthOnly(months[1].month)} by the meals planned in each.</p>}
      </section>
    </main>
  );
}
