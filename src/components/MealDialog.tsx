import { useEffect, useMemo, useRef } from "react";
import { batches, bestPicks, mealKey } from "../lib/advice";
import { householdOf } from "../lib/eaters";
import { costPerPerson, money, recipesFor, type Recipe, type Slot, unpriced } from "../lib/food";
import { foodAtHome, missingFrom } from "../lib/kitchen";
import { plannedWeek, type Planner } from "../lib/load";
import { menuFor } from "../lib/needs";
import { dayName } from "../lib/plan";
import { setMeal, setMeals } from "../server/planner";
import { CookedButton } from "./CookedButton";
import { Dialog } from "./Dialog";
import { MealSearch } from "./MealSearch";
import { RATING_LABELS, RatingButtons } from "./Rating";
import { RecipeDetails } from "./RecipeDetails";
import { TagEditor } from "./Tags";
import { ErrorLine, list, useRun } from "./ui";

/** One meal of the week: its recipe, and the others it can be swapped for. `swap` opens it at those. Saves what's picked, then closes. */
export function MealDialog({ d, date, slot, swap = false, onClose }: { d: Planner; date: string; slot: Slot; swap?: boolean; onClose: () => void }) {
  const { run, busy, error } = useRun();
  const swaps = useRef<HTMLHeadingElement>(null);
  const w = useMemo(() => plannedWeek(d, menuFor(d.needs, d.own, d.items, d.exchanges, d.ratings)), [d]);
  const { menu, pricing, size } = w;
  const recipeId = d.meals.find((m) => m.date === date && m.slot === slot)?.recipeId;
  const recipe = recipeId ? menu.get(recipeId) : undefined;
  const batch = batches(d.meals, menu).get(mealKey({ date, slot }));
  const best = useMemo(() => bestPicks(w, { date, slot }), [w, date, slot]);
  const home = foodAtHome(d.kitchen, d.items, d.today);
  const hasFood = Object.values(home).some((q) => q > 0);
  const others = recipesFor(slot, menu).filter((x) => x.id !== recipeId)
    .map((x) => ({ x, sum: costPerPerson(x, pricing, size), rating: x.rating, tags: d.tags[x.id], missing: hasFood ? missingFrom(x, home, w.people * size, d.items).length : undefined }))
    .sort((a, b) => a.sum - b.sum)
    .map(({ sum, ...row }) => ({ ...row, cost: unpriced(Object.keys(row.x.uses), pricing).length ? null : sum }));
  useEffect(() => {
    if (swap) swaps.current?.scrollIntoView();
  }, [swap]);
  const fmt = (n: number) => money(n, pricing.currency);

  return (
    <Dialog label={recipe?.name ?? `Pick a ${slot === "snack" ? "snack" : "meal"}`} onClose={onClose}>
      {(close) => {
        const save = async (change: () => Promise<unknown>) => { if (await run(change)) close(); };
        const option = (x: Recipe, price: string) => {
          const notes = [x.mins && `${x.mins} min`, x.own && "your recipe", x.unchecked && "check the label", x.rating && `you rated it "${RATING_LABELS[x.rating].toLowerCase()}"`, ...(d.tags[x.id] ?? [])].filter(Boolean).join(", ");
          return (
            <li key={x.id}>
              <button className="pick" disabled={busy} onClick={() => save(() => setMeal({ data: { date, slot, recipeId: x.id } }))}>
                <span>{x.name}<small>{notes}</small></span>
                <span>{price}</span>
              </button>
            </li>
          );
        };
        return (
          <>
            <div className="split dialog-top">
              <p className="muted">{dayName(date)} {slot}</p>
              <button className="link" onClick={close}>Close</button>
            </div>
            <h2>{recipe?.name ?? `Pick a ${slot === "snack" ? "snack" : "meal"}`}</h2>
            <ErrorLine error={error} />
            {recipe && (
              <>
                <RecipeDetails recipe={recipe} household={householdOf(d.settings)} needs={d.needs} pricing={pricing} days={1 + (batch?.feeds?.length ?? 0)}>
                  {batch?.from && (
                    <div className="note">
                      <strong>Already cooked on {dayName(batch.from)}</strong>
                      <p>Reheat it until it's steaming hot all the way through, and only once.</p>
                      <button className="link" disabled={busy} onClick={() => run(() => setMeals({ data: { meals: [{ date, slot, recipeId: recipe.id }] } }))}>Cook it fresh instead</button>
                    </div>
                  )}
                  {batch?.feeds && <p className="note"><strong>Cook enough for {list(batch.feeds.map(dayName))} too.</strong> The amounts below cover it all. Cool the rest quickly and put it in the fridge within an hour or two.</p>}
                  <CookedButton d={d} date={date} slot={slot} batch={batch} />
                </RecipeDetails>
                <h3>Your rating</h3>
                <RatingButtons recipeId={recipe.id} name={recipe.name} rating={recipe.rating} />
                {/* under the buttons, so they don't move when it appears */}
                {(recipe.rating === "ok" || recipe.rating === "no") && (
                  <p className="note"><strong>{recipe.rating === "ok" ? "You rated this just OK." : "You gave this a thumbs down."}</strong> You may want to swap it for one below.</p>
                )}
                <h3>Your tags</h3>
                <TagEditor recipeId={recipe.id} name={recipe.name} tags={d.tags} />
                <button className="secondary" disabled={busy} onClick={() => save(() => setMeal({ data: { date, slot, recipeId: null } }))}>Take off the plan</button>
              </>
            )}
            <h3 ref={swaps}>{others.length === 0 ? `No other ${slot} recipes fit your food needs.` : recipe ? "Swap for" : "Choose one"}</h3>
            {others.length > 0 && (
              <div className="stack tight">
                {best.length > 0 && (
                  <>
                    <p className="muted small">Best matches, by what they do to this week's shop</p>
                    <ul className="picks">{best.map(({ recipe: x, change }) => option(x, change === 0 ? "Same cost" : change < 0 ? `Save ${fmt(-change)}` : `Adds ${fmt(change)}`))}</ul>
                    <p className="muted small">Or find another. Prices are for one person.</p>
                  </>
                )}
                <MealSearch rows={others} items={d.items} currency={pricing.currency}>
                  {(rows) => <ul className="picks">{rows.map(({ x, cost }) => option(x, cost === null ? "Needs a price" : fmt(cost)))}</ul>}
                </MealSearch>
              </div>
            )}
          </>
        );
      }}
    </Dialog>
  );
}
