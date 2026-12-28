import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { eaterName, kcalOf, type Household } from "../lib/eaters";
import { amount, costPerPerson, ingredient, INGREDIENTS, money, noNutrition, nutrition, type Pricing, type Recipe, toMeasure, unpriced } from "../lib/food";
import type { FoodNeeds } from "../lib/needs";
import { showQty } from "../lib/recipes";
import { LabelNote } from "./LabelNote";
import { list } from "./ui";

/** Who gets how much of a dish, when they don't all eat the same. */
function Shares({ eaters }: { eaters: Household["eaters"] }) {
  const all = eaters.reduce((n, e) => n + kcalOf(e), 0);
  if (new Set(eaters.map(kcalOf)).size < 2) return null;
  return <p className="note"><strong>Dish it up by appetite.</strong> {list(eaters.map((e, i) => `${eaterName(e, i)} ${Math.round((kcalOf(e) / all) * 100)}%`))}.</p>;
}

/** What a recipe costs, what's in it and how to make it, for the household. `days` is how many days it's cooked for. `children` go before the ingredients. */
export function RecipeDetails({ recipe, household: h, needs, pricing, days = 1, children }: {
  recipe: Recipe; household: Household; needs: FoodNeeds; pricing: Pricing; days?: number; children?: ReactNode;
}) {
  const n = nutrition([recipe], pricing.items, h.size);
  const names = (ids: string[]) => list(ids.map((i) => ingredient(i, pricing.items).name.toLowerCase()));
  const uncounted = noNutrition(recipe, pricing.items);
  const noPrice = unpriced(uncounted, pricing);
  const portions = h.people * h.size * days;
  return (
    <>
      <p className="muted">
        {recipe.mins && `${recipe.mins} min. `}{recipe.portion && `${amount(toMeasure(recipe.portion * h.size, "g"), "g")} portion. `}About {money(costPerPerson(recipe, pricing, h.size), pricing.currency)}, {n.kcal} kcal, {n.protein}g protein and {n.portions} fruit and veg {n.portions === 1 ? "portion" : "portions"} {h.people > 1 ? "for the average person" : "per person"}.
      </p>
      {uncounted.length > 0 && (
        <p className="muted small">
          The nutrition leaves out {names(uncounted)}{noPrice.length > 0 && <>, and the cost leaves out {names(noPrice)} until you <Link to="/recipes">add a price</Link></>}.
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
      <LabelNote needs={needs} />
      {children}
      <h3>Ingredients for {h.people} {h.people === 1 ? "person" : "people"}{days > 1 && `, ${days} days`}</h3>
      <ul className="plain">
        {recipe.lines ? recipe.lines.map((l, i) => <li key={i}>{showQty(l.qty * portions, l.unit)} {l.name}</li>) : Object.entries(recipe.uses).map(([i, q]) => {
          const { unit, name } = INGREDIENTS[i];
          // "2 eggs" already says what it is; "150g" and "2 slices" don't
          const named = unit.length > 2 && name.toLowerCase().includes(unit);
          return <li key={i}>{amount(toMeasure(q * portions, unit), unit)}{named ? "" : ` ${name.toLowerCase()}`}</li>;
        })}
      </ul>
      <Shares eaters={h.eaters} />
      <h3>Method</h3>
      <ol className="plain">{recipe.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
    </>
  );
}
