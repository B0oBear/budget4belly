import { useEffect, useRef } from "react";
import { amount, costPerPerson, INGREDIENTS, money, nutrition, recipesFor, type Menu, type Pricing, type Slot } from "../lib/food";
import type { FoodNeeds } from "../lib/needs";
import { LabelNote } from "./LabelNote";
import { dayName } from "../lib/plan";

/** One meal of the week: its recipe, and the others it can be swapped for. */
export function MealDialog(props: {
  date: string; slot: Slot; recipeId?: string; people: number; menu: Menu; needs: FoodNeeds; pricing: Pricing; busy: boolean;
  onPick: (recipeId: string | null) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const { people, pricing } = props;
  const recipe = props.recipeId ? props.menu.get(props.recipeId) : undefined;
  const n = recipe && nutrition([recipe]);
  const others = recipesFor(props.slot, props.menu).filter((x) => x.id !== props.recipeId)
    .map((x) => ({ x, cost: costPerPerson(x, pricing) })).sort((a, b) => a.cost - b.cost);
  return (
    <dialog ref={ref} onClose={props.onClose} aria-labelledby="meal-title">
      <div className="split">
        <p className="muted">{dayName(props.date)} {props.slot}</p>
        <button className="link" onClick={() => ref.current?.close()}>Close</button>
      </div>
      <h2 id="meal-title">{recipe?.name ?? "Pick a meal"}</h2>
      {recipe && n && (
        <>
          <p className="muted">
            {recipe.mins} min. About {money(costPerPerson(recipe, pricing), pricing.currency)}, {n.kcal} kcal, {n.protein}g protein and {n.portions} fruit and veg {n.portions === 1 ? "portion" : "portions"} per person.
          </p>
          {recipe.changes && (
            <div className="note">
              <strong>Changed for your food needs</strong>
              <ul className="plain">{recipe.changes.map((c) => <li key={c}>{c}</li>)}</ul>
            </div>
          )}
          <LabelNote needs={props.needs} />
          <h3>Ingredients for {people}</h3>
          <ul className="plain">
            {Object.entries(recipe.uses).map(([i, q]) => {
              const { unit, name } = INGREDIENTS[i];
              // "2 eggs" already says what it is; "150g" and "2 slices" don't
              const named = unit.length > 2 && name.toLowerCase().includes(unit);
              return <li key={i}>{amount(q * people, unit)}{named ? "" : ` ${name.toLowerCase()}`}</li>;
            })}
          </ul>
          <h3>Method</h3>
          <ol className="plain">{recipe.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <button className="secondary" disabled={props.busy} onClick={() => props.onPick(null)}>Take off the plan</button>
        </>
      )}
      <h3>{others.length === 0 ? `No other ${props.slot} recipes fit your food needs.` : recipe ? "Swap for" : "Cheapest first"}</h3>
      <ul className="picks">
        {others.map(({ x, cost }) => (
          <li key={x.id}>
            <button className="pick" disabled={props.busy} onClick={() => props.onPick(x.id)}>
              <span>{x.name}<small>{x.mins} min</small></span>
              <span>{money(cost, pricing.currency)}</span>
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
