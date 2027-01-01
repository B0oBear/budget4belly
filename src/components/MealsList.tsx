import { useState } from "react";
import { categoryOf } from "../lib/categories";
import type { Household } from "../lib/eaters";
import { costPerPerson, type Menu, money, type Pricing, type Rating, RATINGS, type Ratings, type Recipe, RECIPES, unpriced } from "../lib/food";
import type { Tags } from "../lib/tags";
import { missingFrom } from "../lib/kitchen";
import type { Exchanges } from "../lib/exchanges";
import { clashes, type FoodNeeds } from "../lib/needs";
import { Dialog } from "./Dialog";
import { MealSearch } from "./MealSearch";
import { RATING_LABELS, RatingButtons, RatingIcon } from "./Rating";
import { RecipeDetails } from "./RecipeDetails";
import { TagEditor } from "./Tags";
import { Fold, list } from "./ui";

const EFFECTS: Record<Rating, string> = {
  love: "Planned most often", like: "Planned more often", ok: "Can be planned, but marked in case you want to swap it", no: "Never picked for a new plan",
};

/** Every meal, ours and the user's own, to find, open and rate. `home` is the food in their kitchen, if they've listed any. */
export function MealsList({ own, menu, ratings, tags, exchanges, pricing, needs, household, home }: {
  own: Recipe[]; menu: Menu; ratings: Ratings; tags: Tags; exchanges: Exchanges; pricing: Pricing; needs: FoodNeeds; household: Household; home: Record<string, number> | null;
}) {
  const [open, setOpen] = useState<Recipe | null>(null);
  const misfit = open && !menu.has(open.id) ? clashes(needs, open, pricing.items, exchanges) : null;
  const [rating, setRating] = useState<string | null>(null);
  const rows = [...RECIPES, ...own].map((x) => {
    // the menu's version has the swaps for their food needs, so it costs what the Meals page says
    const fitted = menu.get(x.id);
    return { x, missing: home && fitted ? missingFrom(fitted, home, household.people * household.size, pricing.items).length : undefined, rating: ratings[x.id], tags: tags[x.id], cost: fitted && !unpriced(Object.keys(fitted.uses), pricing).length ? costPerPerson(fitted, pricing, household.size) : null };
  });
  return (
    <section className="card" id="meals-list">
      <MealSearch rows={rows} items={pricing.items} currency={pricing.currency} browse>
        {(shown) => (
          <ul className="meal-cards">
            {shown.map(({ x, cost, missing, rating: rated, tags: labels }) => (
              <li key={x.id}>
                <button type="button" className="row-button" onClick={() => setOpen(x)}>
                  {x.name}
                  <small>{[x.own && "Your recipe", x.mins && `${x.mins} min`, cost !== null && `about ${money(cost, pricing.currency)} each`, !menu.has(x.id) && "doesn't fit your food needs"].filter(Boolean).join(", ")}</small>
                  {missing === 0 && <small className="is-under">You have everything</small>}
                  {labels && <small className="tag-line">{labels.join(", ")}</small>}
                </button>
                <button
                  type="button" className={rated ? "rate-button on" : "rate-button"} aria-expanded={rating === x.id}
                  aria-label={`${rated ? `You rated ${x.name} "${RATING_LABELS[rated].toLowerCase()}". Change it` : `Rate ${x.name}`}`} onClick={() => setRating(rating === x.id ? null : x.id)}
                >
                  {rated ? <RatingIcon rating={rated} /> : "Rate"}
                </button>
                {rating === x.id && <RatingButtons recipeId={x.id} name={x.name} rating={rated} />}
              </li>
            ))}
          </ul>
        )}
      </MealSearch>
      <Fold title="What ratings do">
        <p className="muted">Pick the same rating again to clear it.</p>
        <ul className="rating-key">
          {RATINGS.map((r) => (
            <li key={r}>
              <RatingIcon rating={r} />
              <span>{RATING_LABELS[r]}<small>{EFFECTS[r]}</small></span>
            </li>
          ))}
        </ul>
      </Fold>
      {open && (
        <Dialog label={open.name} onClose={() => setOpen(null)}>
          {(close) => (
            <>
              <div className="split dialog-top">
                <p className="muted"><span className="cap">{open.slot}</span>, {categoryOf(open)}</p>
                <button className="link" onClick={close}>Close</button>
              </div>
              <h2>{open.name}</h2>
              <RecipeDetails recipe={menu.get(open.id) ?? misfit?.recipe ?? open} household={household} needs={needs} pricing={pricing}>
                {misfit && <p className="note"><strong>This doesn't fit your food needs</strong>, so it's never on your plans. Swap the {list(misfit.names).toLowerCase()} below to use it.</p>}
              </RecipeDetails>
              <h3>Your rating</h3>
              <RatingButtons recipeId={open.id} name={open.name} rating={ratings[open.id]} />
              <h3>Your tags</h3>
              <TagEditor recipeId={open.id} name={open.name} tags={tags} />
            </>
          )}
        </Dialog>
      )}
    </section>
  );
}
