import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { BudgetDialog } from "../../components/BudgetFields";
import { CookDoubleCard, CupboardCard, DayGuideCard, LeftoversCard, SaveInsteadCard, SwapsCard } from "../../components/MealAdvice";
import { DownloadPlan } from "../../components/DownloadPlan";
import { MealDialog } from "../../components/MealDialog";
import { RatingIcon } from "../../components/Rating";
import { ErrorLine, list, Meter, useRun } from "../../components/ui";
import { PriceCredit } from "../../components/PriceCredit";
import { useUndo } from "../../components/Undo";
import { WeekNav, weekSearch } from "../../components/WeekNav";
import { costPerPerson, money, nutrition, plannable, PLANNED_SLOTS, planPool, recipesFor, shoppingList, shopTotal, SLOTS, type Slot, unpriced } from "../../lib/food";
import { batches, mealKey, shopByMonth, stockWorth } from "../../lib/advice";
import { budgetFor, showRange } from "../../lib/budget";
import { loadPlanner, plannedWeek } from "../../lib/load";
import { menuFor } from "../../lib/needs";
import { addDays, dayName, monthOnly, shortDate, weekDays, weekMonths } from "../../lib/plan";
import { useSaveList } from "../../lib/offlineStore";
import { clearSlot, planWeek } from "../../server/planner";

export const Route = createFileRoute("/_authed/meals")({
  validateSearch: weekSearch,
  loaderDeps: ({ search }) => ({ week: search.week }),
  loader: ({ context, deps }) => loadPlanner(context.user.id, deps),
  head: () => ({ meta: [{ title: "Meals | Budget for Your Belly" }] }),
  component: Meals,
});

/** What a week's meals of one kind are called. */
const KINDS: Record<Slot, { title: string; one: string; many: string }> = {
  breakfast: { title: "Breakfast", one: "breakfast", many: "breakfasts" },
  lunch: { title: "Lunch", one: "lunch", many: "lunches" },
  dinner: { title: "Dinner", one: "dinner", many: "dinners" },
  snack: { title: "Snacks", one: "snack", many: "snacks" },
};
const countOf = (n: number, slot: Slot) => `${n} ${n === 1 ? KINDS[slot].one : KINDS[slot].many}`;

function Meals() {
  const d = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  const { settings: s, week } = d;
  const { run, busy, error } = useRun();
  const [open, setOpen] = useState<{ date: string; slot: Slot } | null>(null);
  const offerUndo = useUndo();
  const [planning, setPlanning] = useState(false);
  const [budgeting, setBudgeting] = useState(false);
  const menu = useMemo(() => menuFor(d.needs, d.own, d.items, d.exchanges, d.ratings), [d.needs, d.own, d.items, d.exchanges, d.ratings]);
  const budget = budgetFor(d, week);
  const fmt = (n: number) => money(n, s.currency);
  const at = (date: string, slot: Slot) => d.meals.find((m) => m.date === date && m.slot === slot)?.recipeId;
  const w = useMemo(() => plannedWeek(d, menu), [d, menu]);
  const { pricing, have, people, size } = w;
  const doubles = useMemo(() => batches(d.meals, menu), [d.meals, menu]);
  const items = shoppingList(menu, d.meals.map((m) => m.recipeId), people * size, pricing, d.stock);
  useSaveList(d);
  const total = shopTotal(items, have);
  const noPrice = unpriced(items.map((i) => i.ing.id), pricing).filter((i) => !have.has(i)).length;
  const left = budget.max - total;
  const months = weekMonths(week);
  const byMonth = s.foodPeriod === "month" && months.length > 1 && total > 0 ? shopByMonth(w) : null;
  const none = PLANNED_SLOTS.filter((slot) => planPool(slot, menu, pricing).length === 0);
  // of those, the ones that only their ratings leave empty
  const disliked = none.filter((slot) => recipesFor(slot, menu).some((x) => plannable(x, pricing)));
  const unfit = none.filter((slot) => !disliked.includes(slot));
  // slots a plan could still fill
  const empty = (PLANNED_SLOTS.length - none.length) * 7 - d.meals.filter((m) => !none.includes(m.slot)).length;
  const planned = d.meals.some((m) => m.slot !== "snack");
  // once the shopping's done, swapping meals or ticking the cupboard saves nothing
  const shopped = d.weekGroceries > 0 || Object.values(d.marks).includes("bought");
  const toCome = addDays(week, 6) >= d.today;
  const carried = stockWorth(d.stock, pricing);
  const plan = async (replace: boolean) => {
    setPlanning(true);
    await run(() => planWeek({ data: { week, replace } }));
    setPlanning(false);
  };
  const fill = (slot: Slot) => run(() => planWeek({ data: { week, slot } }));
  const clear = (slot: Slot, n: number) => run(async () => offerUndo(`Removed ${countOf(n, slot)}`, await clearSlot({ data: { week, slot } })));

  return (
    <main className="page">
      <div className="split">
        <h1>Meals</h1>
        <WeekNav week={week} thisWeek={d.thisWeek} to="/meals" />
      </div>
      <section className="card">
        <div className="split">
          <p className="figure"><strong>{fmt(total)}</strong> of {showRange(budget, fmt)} food budget <button className="link" onClick={() => setBudgeting(true)}>Set budget</button></p>
          <div className="row">
            {empty > 0 && <button disabled={busy} onClick={() => plan(false)}>{planning ? "Planning…" : planned ? "Fill all gaps" : "Plan my week"}</button>}
            {planned && (
              <button className="secondary" disabled={busy} onClick={() => confirm(d.meals.some((m) => m.cooked) ? "Replace this week's meals and snacks with a new plan? Ones you've cooked stay." : "Replace every meal and snack this week with a new plan?") && plan(true)}>
                Start a new plan
              </button>
            )}
          </div>
        </div>
        <Meter value={total} max={budget.max} from={budget.min} label="Planned shop against food budget" />
        <p className={budget.max && left < 0 ? "error" : "muted"}>
          {d.meals.length === 0
            ? `Nothing planned yet. ${budget.max ? "The plan picks meals whose whole shop fits your budget." : "Set a budget if you'd like the plan to keep to one."}`
            : !budget.max ? "You haven't set a food budget, so the plan doesn't limit the cost."
            : left < 0
              ? `${fmt(-left)} over. Swap a meal for a cheaper one, or mark food you already have on the shopping list.`
              : total < budget.min
                ? "Below your range, so there's room for pricier meals if you fancy them."
                : `${fmt(left)} left. This counts whole packs, so some food will carry over to next week.`}{" "}
          {d.meals.length > 0 && <Link to="/shopping" search={{ week }}>See the shopping list</Link>}
        </p>
        {byMonth && <p>This week is in two months: {months.map((m) => `${fmt(byMonth[m.month])} counts towards ${monthOnly(m.month)}'s budget`).join(" and ")}.</p>}
        {carried > 0 && <p>You have about {fmt(carried)} of food at home already, so the shop doesn't buy it again. <Link to="/shopping" search={{ week }}>Check it's still there</Link></p>}
        {noPrice > 0 && <p>That doesn't count {noPrice} {noPrice === 1 ? "ingredient" : "ingredients"} with no price yet. <Link to="/recipes">Add prices</Link></p>}
        {disliked.length > 0 && <p className="error">You've given every {disliked.join(" and ")} we could plan a thumbs down, so plans leave those empty. You can <Link to="/recipes">change your ratings</Link>.</p>}
        {unfit.length > 0 && <p className="error">We have no {unfit.join(" or ")} recipes that we know fit your <Link to="/food">food needs</Link>, so plans leave those empty. You can <Link to="/recipes">add your own</Link>.</p>}
        {!s.eaters && <p>We've sized this for 2,000 kcal a day each. <Link to="/setup">Tell us who you're feeding</Link> to use the right amounts.</p>}
        <ErrorLine error={error} />
        <div className="kinds">
          {PLANNED_SLOTS.map((slot) => {
            const days = weekDays(week).map((date) => ({ date, has: !!at(date, slot) }));
            const n = days.filter((x) => x.has).length;
            return (
              <div key={slot} className="kind" role="group" aria-label={KINDS[slot].title}>
                <p className="split"><strong>{KINDS[slot].title}</strong><small>{n} of 7</small></p>
                <div className="pips" aria-hidden="true">{days.map((x) => <i key={x.date} className={x.has ? "on" : ""} />)}</div>
                <div className="kind-actions">
                  {n < 7 && !none.includes(slot) && <button className="small" disabled={busy} aria-label={`Add ${countOf(7 - n, slot)}`} onClick={() => fill(slot)}>Add {7 - n}</button>}
                  {n > 0 && <button className="secondary small" disabled={busy} aria-label={`Remove ${countOf(n, slot)}`} onClick={() => clear(slot, n)}>Remove</button>}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {budget.max > 0 && left < 0 && <SaveInsteadCard over={-left} fmt={fmt} />}
      {!shopped && toCome && (
        <>
          {(left < 0 || !budget.max) && <SwapsCard w={w} max={budget.max} />}
          <CupboardCard w={w} userId={user.id} />
        </>
      )}

      <div className="week">
        {weekDays(week).map((date) => {
          const eaten = SLOTS.flatMap((slot) => menu.get(at(date, slot) ?? "") ?? []);
          const n = nutrition(eaten, d.items, size);
          // adds up the rounded prices on the cards, so the day matches what's shown
          const each = eaten.reduce((sum, x) => sum + costPerPerson(x, pricing, size), 0);
          const missing = eaten.some((x) => unpriced(Object.keys(x.uses), pricing).length > 0);
          return (
            <section key={date} className={date === d.today ? "day today" : "day"}>
              <header>
                <h2>{dayName(date)}</h2>
                <p className="muted">{date === d.today ? "Today" : shortDate(date)}</p>
                {n.kcal > 0 && <p className="muted small facts"><span>{n.kcal} kcal</span><span>{n.portions} fruit and veg</span><span>{n.protein}g protein</span></p>}
              </header>
              {SLOTS.map((slot) => {
                const recipe = menu.get(at(date, slot) ?? "");
                const batch = doubles.get(mealKey({ date, slot }));
                return (
                  <button key={slot} className={recipe ? "meal" : "meal empty"} onClick={() => setOpen({ date, slot })}>
                    <small>{slot}</small>
                    <span>{recipe?.name ?? (slot === "snack" ? "Add a snack" : "Add a meal")}</span>
                    {recipe && <small className="cost">{unpriced(Object.keys(recipe.uses), pricing).length ? "Needs a price" : `${fmt(costPerPerson(recipe, pricing, size))} each`}{batch?.from ? ", already cooked" : recipe.mins && `, ${recipe.mins} min`}</small>}
                    {d.meals.find((m) => m.date === date && m.slot === slot)?.cooked && !batch?.from && <small className="batch">Cooked</small>}
                    {batch && <small className="batch">{batch.from ? `Leftovers from ${dayName(batch.from)}` : `Cook extra for ${list(batch.feeds!.map(dayName))}`}</small>}
                    {recipe?.rating === "ok" && <small className="rated"><RatingIcon rating="ok" /> You rated this just OK. Swap it?</small>}
                    {recipe?.rating === "no" && <small className="rated"><RatingIcon rating="no" /> You gave this a thumbs down</small>}
                  </button>
                );
              })}
              {eaten.length > 0 && (
                <p className="day-total">
                  <small>Day total</small>
                  <strong>{fmt(each * people)}</strong>
                  {people > 1 && <small>{fmt(each)} each</small>}
                  {missing && <small>Some prices missing</small>}
                </p>
              )}
            </section>
          );
        })}
      </div>
      {d.meals.some((m) => menu.has(m.recipeId)) && <DownloadPlan key={week} w={w} />}
      {d.meals.length > 0 && <p className="muted small">Day totals count only the food you'd eat{people > 1 && ", for everyone you're feeding"}. The shop at the top costs more because you buy whole packs, and what's left over can go towards other meals.</p>}
      <p className="muted small">Nutrition is a rough estimate for {people > 1 ? "the average person you're feeding" : "one person"}, sized for about {Math.round(w.kcal).toLocaleString("en-GB")} kcal a day. Fruit and veg is in portions: aim for at least 5. Ingredients in your own recipes that we don't know aren't counted.</p>
      {planned && (
        <>
          {toCome && <DayGuideCard w={w} show={s.dayGuide} />}
          {toCome && <CookDoubleCard w={w} />}
          {addDays(week, 7) >= d.thisWeek && <LeftoversCard w={w} />}
        </>
      )}
      <PriceCredit base={d.base} />

      {budgeting && <BudgetDialog week={week} value={budget} own={!!d.budgets[week]} period={s.foodPeriod} onClose={() => setBudgeting(false)} />}
      {open && <MealDialog key={`${open.date} ${open.slot}`} d={d} {...open} onClose={() => setOpen(null)} />}
    </main>
  );
}
