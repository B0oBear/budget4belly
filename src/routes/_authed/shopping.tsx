import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { ExportList } from "../../components/ExportList";
import { LabelNote } from "../../components/LabelNote";
import { PutAway } from "../../components/PutAway";
import { PriceCredit } from "../../components/PriceCredit";
import { ErrorLine, fromMinor, Meter, toMinor, useRun } from "../../components/ui";
import { useUndo } from "../../components/Undo";
import { WeekNav, weekSearch } from "../../components/WeekNav";
import { priceNote } from "../../lib/basePrice";
import { householdOf } from "../../lib/eaters";
import { AISLES, amount, isCustom, money, shoppingList, shopTotal, type ShopItem, unpriced } from "../../lib/food";
import { budgetFor, goalLabel, showRange } from "../../lib/budget";
import { takeAway } from "../../lib/exportList";
import { toTopUp } from "../../lib/kitchen";
import { loadKitchen } from "../../lib/load";
import { menuFor, mustCheckLabels } from "../../lib/needs";
import { applyChanges, type Mark, tickExtra } from "../../lib/offline";
import { change, forgetExtra, useSaved, useSaveList } from "../../lib/offlineStore";
import { addDays, monthOnly, shortDate, weekMonths } from "../../lib/plan";
import { addSaving, dropStock, logShop, setPrice } from "../../server/planner";
import { deleteTodo } from "../../server/todos";

export const Route = createFileRoute("/_authed/shopping")({
  validateSearch: weekSearch,
  loaderDeps: ({ search }) => ({ week: search.week }),
  loader: ({ context, deps }) => loadKitchen(context.user.id, deps),
  head: () => ({ meta: [{ title: "Shopping | Budget for Your Belly" }] }),
  component: Shopping,
});

function Shopping() {
  const loaded = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  // ticks and extras show straight away, and are sent in the background, so they work with no signal
  const { changes, problem } = useSaved(user.id);
  const d = useMemo(() => applyChanges(loaded, changes), [loaded, changes]);
  const { settings: s, week } = d;
  const { run, busy, error } = useRun();
  const offerUndo = useUndo();
  const [open, setOpen] = useState<string | null>(null);
  const { people, size } = householdOf(s);
  const fmt = (n: number) => money(n, s.currency);
  const pricing = { currency: s.currency, prices: d.prices, base: d.base, items: d.items };
  const items = shoppingList(menuFor(d.needs, d.own, d.items, d.exchanges), d.meals.map((m) => m.recipeId), people * size, pricing, d.stock);
  useSaveList(loaded);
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
  // food their meals need is on the list above already
  const low = toTopUp(d.kitchen, d.today, d.extras).filter((k) => !toBuy.some((i) => i.ing.id === k.item));
  const budget = budgetFor(d, week);
  const left = budget.max - d.weekGroceries;
  const months = weekMonths(week);
  const mark = (item: string, state: Mark | null) => change(user.id, { kind: "mark", week, item, state });

  async function onLog(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = new FormData(e.currentTarget).get("amount");
    await run(() => logShop({ data: { week, amount: toMinor(value) } }));
  }
  function onExtra(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = String(new FormData(e.currentTarget).get("title") ?? "").trim();
    if (!title) return;
    change(user.id, { kind: "add", title, done: false, at: Date.now() });
    e.currentTarget.reset();
  }

  const line = (i: ShopItem) => {
    const { id, name, pack, unit } = i.ing;
    const custom = isCustom(id);
    // abroad, a UK price is only a starting point
    const note = d.prices[id] !== undefined ? "your price" : priceNote(s.currency === "GBP" ? d.base[id] : undefined);
    const per = custom ? (unit ? `${pack}${unit}` : "one") : "one pack";
    const unknown = noPrice.includes(id);
    const shown = open === id;
    return (
      <li key={id} className={d.marks[id] === "bought" ? "done" : ""}>
        <label>
          <input type="checkbox" checked={d.marks[id] === "bought"} onChange={(e) => mark(id, e.target.checked ? "bought" : null)} />
          <span>{name}<small>{custom ? amount(i.need, unit) : `${i.packs} × ${amount(pack, unit)}`}</small></span>
        </label>
        <strong className="cost">{unknown ? <small>No price</small> : fmt(i.cost)}</strong>
        <button className="more" aria-expanded={shown} aria-label={`More about ${name}`} onClick={() => setOpen(shown ? null : id)}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
        </button>
        {shown && (
          <div className="item-more note">
            {!custom && <p>Your meals use {amount(i.need, unit)}{i.stock ? `, and you have ${amount(i.stock, unit)} at home already` : ""}. {fmt(i.each)} a pack: {note}.</p>}
            <form
              className="row price"
              onSubmit={async (e) => {
                e.preventDefault();
                const v = String(new FormData(e.currentTarget).get("price") ?? "").trim();
                if (await run(() => setPrice({ data: { item: id, price: v ? toMinor(v) : null } }))) setOpen(null);
              }}
            >
              <label>Your shop's price {custom ? (unit ? `per ${per}` : "each") : "for one pack"}
                <input name="price" inputMode="decimal" defaultValue={unknown ? "" : fromMinor(i.each)} />
              </label>
              <button className="small" disabled={busy}>Save price</button>
            </form>
            <small>Leave the price empty to {custom ? "clear it" : "go back to ours"}.</small>
            <button className="secondary small" disabled={busy} onClick={() => { setOpen(null); mark(id, "have"); }}>I already have this</button>
          </div>
        )}
      </li>
    );
  };

  return (
    <main className="page medium">
      <div className="split">
        <h1>Shopping</h1>
        <WeekNav week={week} thisWeek={d.thisWeek} to="/shopping" />
      </div>
      <ErrorLine error={error ?? (problem?.kind === "error" ? problem.message : null)} />
      <div role="status">
        {changes.length > 0 && problem?.kind === "offline" && <p className="note"><strong>You're offline.</strong> What you tick or add is saved on this device and will be sent when you're back online.</p>}
        {changes.length > 0 && problem?.kind === "signin" && <p className="note">You've been signed out. <Link to="/login" search={{ redirect: "/shopping" }} reloadDocument>Sign in</Link> to save what you've ticked and added.</p>}
      </div>
      {items.length === 0 ? (
        <section className="card">
          <p>There are no meals planned for this week, so there's nothing to buy.</p>
          <p><Link to="/meals" search={{ week }} className="button">Plan the meals</Link></p>
        </section>
      ) : (
        <>
          <section className="card">
            <div className="split">
              <p className="figure"><strong>{fmt(total)}</strong> of {showRange(budget, fmt)} food budget</p>
              {budget.max > 0 && <strong className={total > budget.max ? "is-over" : "is-under"}>{total > budget.max ? `${fmt(total - budget.max)} over` : `${fmt(budget.max - total)} left`}</strong>}
            </div>
            <Meter value={total} max={budget.max} from={budget.min} label="Shopping list against food budget" />
            {noPrice.length > 0 && <p>The total doesn't count {noPrice.length} {noPrice.length === 1 ? "item" : "items"} with no price yet.</p>}
          </section>
          <ExportList key={week} list={toExport} week={week} />
          <LabelNote needs={d.needs} />
          {toBuy.length > 0 && (
            <div className="trolley">
              <div className="split">
                <strong>{bought.length} of {toBuy.length} in the trolley</strong>
                <span><strong>{fmt(shopTotal(bought, have))}</strong> <small>of {fmt(total)}</small></span>
              </div>
              <Meter value={bought.length} max={toBuy.length} label="Items in the trolley" />
            </div>
          )}
          {AISLES.map((aisle) => {
            const here = toBuy.filter((i) => i.ing.aisle === aisle && d.marks[i.ing.id] !== "bought");
            return here.length > 0 && (
              <section key={aisle}>
                <h2>{aisle} <small>{here.length} left</small></h2>
                <ul className="lines shop">{here.map(line)}</ul>
              </section>
            );
          })}
          {bought.length > 0 && (
            <section>
              <h2>In the trolley <small>{bought.length}</small></h2>
              <ul className="lines shop">{bought.map(line)}</ul>
            </section>
          )}
          {home.length > 0 && (
            <section>
              <h2>Already at home</h2>
              <ul className="lines">
                {home.map((i) => (
                  <li key={i.ing.id}>
                    <span>{i.ing.name}<small>uses {amount(i.need, i.ing.unit)}{!have.has(i.ing.id) && ` of the ${amount(i.stock, i.ing.unit)} you had at the start of the week`}</small></span>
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
            <li key={t.at} className={t.done ? "done" : ""}>
              <label>
                <input type="checkbox" checked={t.done} onChange={(e) => change(user.id, tickExtra(t, e.target.checked))} />
                <span>{t.title}</span>
              </label>
              <button className="link quiet" onClick={() => (t.id < 0 ? forgetExtra(user.id, t.at) : run(async () => offerUndo(`${t.title} removed`, await deleteTodo({ data: { id: t.id } }))))} aria-label={`Remove ${t.title}`}>Remove</button>
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={onExtra}>
          <input name="title" required maxLength={100} aria-label="Extra item" placeholder="Washing-up liquid" />
          <button className="secondary">Add item</button>
        </form>
        {low.length > 0 && (
          <div className="note stack tight">
            <p><strong>Running low at home.</strong> Tap one to add it to the list, or <Link to="/kitchen">check your kitchen</Link>.</p>
            <div className="chips">
              {low.map((k) => <button key={k.id} type="button" aria-label={`Add ${k.name}`} onClick={() => change(user.id, { kind: "add", title: k.name, done: false, at: Date.now() })}>{k.name}</button>)}
            </div>
          </div>
        )}
        {items.length === 0 && toExport.aisles.length > 0 && <ExportList key={week} list={toExport} week={week} />}
      </section>
      <section className="card">
        <h2>After the shop</h2>
        <PutAway
          week={week} bought={bought.filter((i) => !d.putAway.includes(i.ing.id))} extras={d.extras.filter((t) => t.done && !t.away && t.id > 0)}
          kitchen={d.kitchen} log={d.log} items={d.items} waiting={changes.length > 0}
        />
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
