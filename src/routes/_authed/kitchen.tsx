import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useRef, useState, type ComponentProps } from "react";
import { Dialog } from "../../components/Dialog";
import { KeptForm, keptStart } from "../../components/KeptForm";
import { RecipeDetails } from "../../components/RecipeDetails";
import { ThrowAway } from "../../components/ThrowAway";
import { ErrorLine, Fold, list, useRun } from "../../components/ui";
import { useUndo } from "../../components/Undo";
import { householdOf } from "../../lib/eaters";
import { search } from "../../lib/exchanges";
import { amount, ingredient, money, shoppingList } from "../../lib/food";
import { canMake, foodAtHome, foodOf, hint, HOUSEHOLD, householdCost, isPast, type Kept, type KitchenEvent, type Place, placeFor, PLACES, reminder, sameTitle, showDays, stepOf, useSoon, wasteOf } from "../../lib/kitchen";
import { loadKitchen, plannedWeek } from "../../lib/load";
import { menuFor } from "../../lib/needs";
import { useSaveList } from "../../lib/offlineStore";
import { addDays, dayDate, monthOnly, shortDate } from "../../lib/plan";
import { answerHint, deleteWaste, setKeptQty, stillEnough } from "../../server/kitchen";
import { planFromKitchen } from "../../server/planner";
import { addTodo } from "../../server/todos";

export const Route = createFileRoute("/_authed/kitchen")({
  loader: ({ context }) => loadKitchen(context.user.id),
  head: () => ({ meta: [{ title: "What you've got | Budget for Your Belly" }] }),
  component: Kitchen,
});

const FIRST = 8, MEALS = 6, HINTS = 3;

function Kitchen() {
  const d = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  const { run, busy, error } = useRun();
  const offerUndo = useUndo();
  const navigate = useNavigate();
  const [throwing, setThrowing] = useState<Kept | null>(null);
  const [typed, setTyped] = useState("");
  const [form, setForm] = useState<ComponentProps<typeof KeptForm>["start"] | null>(null);
  const [recipeId, setRecipeId] = useState<string | null>(null);
  const [replace, setReplace] = useState(false);
  const [all, setAll] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useSaveList(d);
  const { kitchen, items, today, log } = d;
  const fmt = (n: number) => money(n, d.settings.currency);
  const menu = useMemo(() => menuFor(d.needs, d.own, d.items, d.exchanges, d.ratings), [d]);
  const w = useMemo(() => plannedWeek(d, menu), [d, menu]);
  const portions = w.people * w.size;
  const meals = useMemo(() => canMake(menu, kitchen, portions, w.pricing, today), [menu, kitchen, portions, w, today]);
  const toBuy = new Set(shoppingList(menu, d.meals.map((m) => m.recipeId), portions, w.pricing, d.stock)
    .filter((i) => i.packs > 0 && !w.have.has(i.ing.id) && d.marks[i.ing.id] !== "bought").map((i) => i.ing.id));
  const low = kitchen.filter((k) => reminder(k, today));
  const hasFood = Object.values(foodAtHome(kitchen, items, today)).some((q) => q > 0);
  const soon = useSoon(kitchen, today);
  const hints = kitchen.flatMap((k) => { const days = hint(k, log); return days ? [{ k, days }] : []; }).slice(0, HINTS);
  const household = householdCost(kitchen, log);
  const waste = wasteOf(log, today);
  const opened = recipeId && menu.get(recipeId);

  const name = typed.trim();
  const found = search(typed, items, () => true).slice(0, FIRST);
  const add = (start: { name: string; item: string | null; place: Place; qty: number | null }) => setForm({ low: null, lasts: null, useBy: null, price: null, ...start });
  const closeForm = () => {
    setForm(null);
    setTyped("");
    box.current?.focus();
  };
  const howMuch = (k: Kept) => (k.qty > 0 ? amount(k.qty, foodOf(k, items)?.unit ?? "") : "None left");
  const dated = (k: Kept) => (k.useBy === null || k.qty <= 0 ? "" : isPast(k, today) ? ", past its use-by date" : `, use by ${k.useBy === today ? "today" : dayDate(k.useBy)}`);
  const wasted = (e: KitchenEvent) => amount(e.qty, foodOf(e, items)?.unit ?? "");
  const plan = async (week: string) => {
    if (await run(() => planFromKitchen({ data: { week, replace } }))) await navigate({ to: "/meals", search: { week } });
  };

  return (
    <main className="page medium">
      <h1>What you've got</h1>
      <p>List what's in your kitchen, and we'll remind you when things need topping up and plan meals around the food you already have.</p>
      <ErrorLine error={error} />
      {low.length > 0 && (
        <section className="card">
          <h2>Time to top up</h2>
          <ul className="lines">
            {low.map((k) => {
              const listed = d.extras.some((e) => !e.done && sameTitle(e.title, k.name));
              const due = reminder(k, today) === "check";
              const food = foodOf(k, items);
              return (
                <li key={k.id} className="tip">
                  <span>
                    {k.name}
                    <small>{due ? "You may be running out by now" : howMuch(k)}{listed ? ". On your shopping list" : k.item && toBuy.has(k.item) ? ". Your meals need it, so it's on this week's shopping list" : ""}</small>
                  </span>
                  <div className="row">
                    {!listed && !(k.item && toBuy.has(k.item)) && (
                      <button className="small" disabled={busy} aria-label={`Add ${k.name} to the shopping list`} onClick={() => run(() => addTodo({ data: { title: k.name, userId: user.id } }))}>Add to shopping list</button>
                    )}
                    {due && <button className="secondary small" disabled={busy} aria-label={`There's still enough ${k.name}`} onClick={() => run(() => stillEnough({ data: { id: k.id } }))}>Still got enough</button>}
                    <button className="secondary small" aria-label={`Topped up ${k.name}`} onClick={() => setForm({ ...keptStart(k), useBy: null, qty: food ? k.qty + food.pack : null })}>Topped up</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {soon.length > 0 && (
        <section className="card">
          <h2>Use these soon</h2>
          <ul className="lines">
            {soon.map((k) => (
              <li key={k.id} className="tip">
                <span>{k.name}<small className={isPast(k, today) ? "is-over" : ""}>{howMuch(k)}{dated(k)}</small></span>
                <button className="secondary small" aria-label={`Threw away ${k.name}`} onClick={() => setThrowing(k)}>Threw it away</button>
              </li>
            ))}
          </ul>
          <p className="muted small">Plan your meals below and we'll try to use them in time. We leave out anything past its date. If you've frozen something, take its date off.</p>
        </section>
      )}
      {hints.length > 0 && (
        <section className="card">
          <h2>Want a reminder?</h2>
          <ul className="lines">
            {hints.map(({ k, days }) => (
              <li key={k.id} className="tip">
                <span>{k.name}<small>You top this up about every {showDays(days)}{k.lasts !== null && `, and we remind you after ${showDays(k.lasts)}`}</small></span>
                <div className="row">
                  <button className="small" disabled={busy} aria-label={`Remind me about ${k.name} every ${showDays(days)}`} onClick={() => run(() => answerHint({ data: { id: k.id, lasts: days } }))}>Remind me after {showDays(days)}</button>
                  <button className="secondary small" disabled={busy} aria-label={`No thanks, ${k.name}`} onClick={() => run(() => answerHint({ data: { id: k.id, lasts: null } }))}>No thanks</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="card">
        <h2>Add something</h2>
        <input ref={box} type="search" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} aria-label="What have you got?" placeholder="Milk, rice, bin bags…" />
        {name ? (
          <ul className="picks">
            {found.map((f) => (
              <li key={f.id}>
                <button type="button" className="pick" onClick={() => add({ name: f.name, item: f.id, place: placeFor(f), qty: f.pack })}>
                  <span>{f.name}{kitchen.some((k) => k.item === f.id) && <small>Already on your list</small>}</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="pick" onClick={() => add({ name, item: null, place: HOUSEHOLD.find(([n]) => sameTitle(n, name))?.[1] ?? "Other", qty: null })}>
                <span>Add “{name}”<small>As something we can't plan meals with</small></span>
              </button>
            </li>
          </ul>
        ) : (
          <div className="chips">
            {HOUSEHOLD.filter(([n]) => !kitchen.some((k) => sameTitle(k.name, n))).map(([n, place]) => (
              <button key={n} type="button" onClick={() => add({ name: n, item: null, place, qty: null })}>{n}</button>
            ))}
          </div>
        )}
      </section>
      {hasFood && (
        <section className="card">
          <h2>Cook with what you've got</h2>
          <p>We'll fill your empty meals with ones that use this food, and take it off the shopping list.</p>
          <label className="row tick"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Pick new meals for ones I've already planned too</label>
          <div className="row">
            <button disabled={busy} onClick={() => plan(d.thisWeek)}>{busy ? "Working…" : "Plan this week"}</button>
            <button className="secondary" disabled={busy} onClick={() => plan(addDays(d.thisWeek, 7))}>Plan next week</button>
          </div>
          <p className="muted small">Days that have gone stay as they are. Meals use food by any use-by date you've added, but check the pack before you cook. If your kitchen changes, plan again to update the shopping list.</p>
          {meals.length > 0 && (
            <>
              <h3>Meals you're closest to making</h3>
              <ul className="lines">
                {meals.slice(0, all ? 30 : MEALS).map(({ recipe, missing }) => (
                  <li key={recipe.id}>
                    <button className="row-button" onClick={() => setRecipeId(recipe.id)}>
                      {recipe.name}
                      <small>{missing.length ? `Needs ${list(missing.map((id) => ingredient(id, items).name.toLowerCase()))}` : "You have everything"}</small>
                    </button>
                    <small className="cap">{recipe.slot}</small>
                  </li>
                ))}
              </ul>
              {!all && meals.length > MEALS && <div><button className="secondary small" onClick={() => setAll(true)}>Show more meals</button></div>}
            </>
          )}
        </section>
      )}
      {PLACES.map((place) => {
        const here = kitchen.filter((k) => k.place === place);
        return here.length > 0 && (
          <section key={place}>
            <h2>{place} <small>{here.length}</small></h2>
            <ul className="lines">
              {here.map((k) => {
                const step = stepOf(foodOf(k, items));
                const set = (qty: number) => run(() => setKeptQty({ data: { id: k.id, qty: Math.max(0, +qty.toFixed(2)) } }));
                return (
                  <li key={k.id}>
                    <button className="row-button" aria-label={`Change ${k.name}, ${howMuch(k)}`} onClick={() => setForm(keptStart(k))}>
                      {k.name}<small className={k.qty > 0 && isPast(k, today) ? "is-over" : ""}>{howMuch(k)}{dated(k)}</small>
                    </button>
                    <div className="stepper">
                      <button className="secondary" disabled={busy || k.qty <= 0} aria-label={`Less ${k.name}`} onClick={() => set(k.qty - step)}>−</button>
                      <button className="secondary" disabled={busy} aria-label={`More ${k.name}`} onClick={() => set(k.qty + step)}>+</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {kitchen.length > 0 && <p className="muted small">Tap something to change it or set a reminder. When you cook a planned meal, press “I've cooked this” on it and we'll take off what it used. For anything else, use −. <Link to="/shopping">See the shopping list</Link></p>}
      {household.rows.length + household.unknown.length > 0 && (
        <section className="card">
          <h2>What household things cost</h2>
          {household.total > 0 && <p className="figure"><strong>{fmt(household.total)}</strong> a month, roughly</p>}
          {household.rows.length > 0 && <ul className="lines">{household.rows.map(({ k, monthly }) => <li key={k.id}><span>{k.name}</span><strong>{fmt(monthly)}</strong></li>)}</ul>}
          {household.unknown.length > 0 && <p className="muted small">To count {list(household.unknown.slice(0, 4).map((k) => k.name.toLowerCase()).concat(household.unknown.length > 4 ? [`${household.unknown.length - 4} more`] : []))}, add what a top-up costs and how long it lasts. We work out how long by ourselves once you've topped up three times.</p>}
        </section>
      )}
      {waste.rows.length > 0 && (
        <section className="card">
          <h2>Thrown away</h2>
          <p><strong>{fmt(waste.month)}</strong> of food in {monthOnly(today.slice(0, 7))}, and {fmt(waste.quarter)} over the last 90 days.</p>
          <Fold title="What it was">
            <ul className="lines">
              {waste.rows.slice(0, 30).map((e) => (
                <li key={e.id}>
                  <span>{e.name}<small>{wasted(e)}, {shortDate(e.date)}</small></span>
                  {e.worth !== null && <strong>{fmt(e.worth)}</strong>}
                  <button className="link quiet" disabled={busy} aria-label={`Remove ${e.name} from this list`} onClick={() => run(async () => offerUndo(`${e.name} removed`, await deleteWaste({ data: { id: e.id } })))}>Remove</button>
                </li>
              ))}
            </ul>
          </Fold>
        </section>
      )}
      {form && <KeptForm key={form.id ?? form.name} start={form} items={items} currency={d.settings.currency} onClose={closeForm} onThrow={() => setThrowing(kitchen.find((k) => k.id === form.id && k.qty > 0) ?? null)} />}
      {throwing && <ThrowAway key={`waste ${throwing.id}`} k={throwing} items={items} onClose={() => setThrowing(null)} />}
      {opened && (
        <Dialog key={opened.id} label={opened.name} onClose={() => setRecipeId(null)}>
          {(close) => (
            <>
              <div className="split">
                <h2>{opened.name}</h2>
                <button className="link" onClick={close}>Close</button>
              </div>
              <RecipeDetails recipe={opened} household={householdOf(d.settings)} needs={d.needs} pricing={w.pricing} />
            </>
          )}
        </Dialog>
      )}
    </main>
  );
}
