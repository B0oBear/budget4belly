import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { amount, costPerPerson, ingredient, INGREDIENTS, money, noNutrition, nutrition, recipesFor, type Menu, type Pricing, type Slot, unpriced } from "../lib/food";
import { showQty } from "../lib/recipes";
import { RATING_LABELS, RatingIcon } from "./Rating";
import { list } from "./ui";
import type { FoodNeeds } from "../lib/needs";
import { LabelNote } from "./LabelNote";
import type { Batch } from "../lib/advice";
import { dayName } from "../lib/plan";

/** One meal of the week: its recipe, and the others it can be swapped for. */
export function MealDialog(props: {
  date: string; slot: Slot; recipeId?: string; people: number; menu: Menu; needs: FoodNeeds; pricing: Pricing; busy: boolean;
  /** Set when it's cooked along with another day's. `onFresh` cooks this one by itself instead. */
  batch?: Batch; onFresh: () => void;
  onPick: (recipeId: string | null) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const { pricing, batch } = props;
  const people = props.people * (1 + (batch?.feeds?.length ?? 0));
  const recipe = props.recipeId ? props.menu.get(props.recipeId) : undefined;
  const n = recipe && nutrition([recipe], pricing.items);
  const names = (ids: string[]) => list(ids.map((i) => ingredient(i, pricing.items).name.toLowerCase()));
  const uncounted = recipe ? noNutrition(recipe, pricing.items) : [];
  const noPrice = unpriced(uncounted, pricing);
  const others = recipesFor(props.slot, props.menu).filter((x) => x.id !== props.recipeId)
    .map((x) => ({ x, cost: costPerPerson(x, pricing) })).sort((a, b) => a.cost - b.cost);
  return (
    <dialog ref={ref} onClose={props.onClose} aria-labelledby="meal-title">
      <div className="split">
        <p className="muted">{dayName(props.date)} {props.slot}</p>
        <button className="link" onClick={() => ref.current?.close()}>Close</button>
      </div>
      <h2 id="meal-title">{recipe?.name ?? `Pick a ${props.slot === "snack" ? "snack" : "meal"}`}</h2>
      {recipe && n && (
        <>
          <p className="muted">
            {recipe.mins && `${recipe.mins} min. `}{recipe.portion && `${amount(recipe.portion, "g")} portion. `}About {money(costPerPerson(recipe, pricing), pricing.currency)}, {n.kcal} kcal, {n.protein}g protein and {n.portions} fruit and veg {n.portions === 1 ? "portion" : "portions"} per person.
          </p>
          {uncounted.length > 0 && (
            <p className="muted small">
              The nutrition leaves out {names(uncounted)}{noPrice.length > 0 && <>, and the cost leaves out {names(noPrice)} until you <Link to="/recipes">add a price</Link></>}.
            </p>
          )}
          {(recipe.rating === "ok" || recipe.rating === "no") && (
            <p className="note">
              <RatingIcon rating={recipe.rating} /> <strong>{recipe.rating === "ok" ? "You rated this just OK before." : "You gave this a thumbs down."}</strong> You may want to swap it for one below, or <Link to="/recipes" hash="meals-list">change your rating</Link>.
            </p>
          )}
          {recipe.unchecked && (
            <p className="note"><strong>We can't check this one fully.</strong> We don't know if {list(recipe.unchecked)} {recipe.unchecked.length === 1 ? "suits" : "suit"} your food needs, so check the label.</p>
          )}
          {recipe.changes && (
            <div className="note">
              <strong>Changed for your food needs</strong>
              <ul className="plain">{recipe.changes.map((c) => <li key={c}>{c}</li>)}</ul>
            </div>
          )}
          <LabelNote needs={props.needs} />
          {batch?.from && (
            <div className="note">
              <strong>Already cooked on {dayName(batch.from)}</strong>
              <p>Reheat it until it's steaming hot all the way through, and only once.</p>
              <button className="link" disabled={props.busy} onClick={props.onFresh}>Cook it fresh instead</button>
            </div>
          )}
          {batch?.feeds && <p className="note"><strong>Cook enough for {list(batch.feeds.map(dayName))} too.</strong> The amounts below cover it all. Cool the rest quickly and put it in the fridge within an hour or two.</p>}
          <h3>Ingredients for {people}{batch?.feeds && " portions"}</h3>
          <ul className="plain">
            {recipe.lines ? recipe.lines.map((l, i) => <li key={i}>{showQty(l.qty * people, l.unit)} {l.name}</li>) : Object.entries(recipe.uses).map(([i, q]) => {
              const { unit, name } = INGREDIENTS[i];
              // "2 eggs" already says what it is; "150g" and "2 slices" don't
              const named = unit.length > 2 && name.toLowerCase().includes(unit);
              return <li key={i}>{amount(q * people, unit)}{named ? "" : ` ${name.toLowerCase()}`}</li>;
            })}
          </ul>
          <h3>Method</h3>
          <ol className="plain">{recipe.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          <button className="secondary" disabled={props.busy} onClick={() => props.onPick(null)}>Take off the plan</button>
        </>
      )}
      <h3>{others.length === 0 ? `No other ${props.slot} recipes fit your food needs.` : recipe ? "Swap for" : "Cheapest first"}</h3>
      <ul className="picks">
        {others.map(({ x, cost }) => {
          const missing = unpriced(Object.keys(x.uses), pricing).length > 0;
          const notes = [x.mins && `${x.mins} min`, x.own && "your recipe", x.unchecked && "check the label", x.rating && `you rated it "${RATING_LABELS[x.rating].toLowerCase()}"`].filter(Boolean).join(", ");
          return (
          <li key={x.id}>
            <button className="pick" disabled={props.busy} onClick={() => props.onPick(x.id)}>
              <span>{x.name}<small>{notes}</small></span>
              <span>{missing ? (cost ? `${money(cost, pricing.currency)} or more` : "No price yet") : money(cost, pricing.currency)}</span>
            </button>
          </li>
          );
        })}
      </ul>
    </dialog>
  );
}
