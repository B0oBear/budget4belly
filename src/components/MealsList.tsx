import { costPerPerson, type Menu, money, type Pricing, type Rating, RATINGS, type Ratings, type Recipe, RECIPES, SLOTS, unpriced } from "../lib/food";
import { RATING_LABELS, RatingButtons, RatingIcon } from "./Rating";

const HEADINGS = { breakfast: "Breakfasts", lunch: "Lunches", dinner: "Dinners", snack: "Snacks" };

const EFFECTS: Record<Rating, string> = {
  love: "Planned most often", like: "Planned more often", ok: "Can be planned, but marked in case you want to swap it", no: "Never picked for a new plan",
};

/** Every meal, ours and the user's own, to rate. */
export function MealsList({ own, menu, ratings, pricing }: { own: Recipe[]; menu: Menu; ratings: Ratings; pricing: Pricing }) {
  const all = [...RECIPES, ...own].sort((a, b) => a.name.localeCompare(b.name, "en"));
  return (
    <section className="card" id="meals-list">
      <h2>Meals list</h2>
      <p className="muted">Our meals and yours. Rate them to shape your plans, and change your mind whenever you like. Pick the same rating again to clear it.</p>
      <ul className="rating-key">
        {RATINGS.map((r) => (
          <li key={r}>
            <RatingIcon rating={r} />
            <span>{RATING_LABELS[r]}<small>{EFFECTS[r]}</small></span>
          </li>
        ))}
      </ul>
      {SLOTS.map((slot) => {
        const meals = all.filter((x) => x.slot === slot);
        return (
          <div key={slot}>
            <h3>{HEADINGS[slot]}</h3>
            <ul className="lines">
              {meals.map((x) => {
                // the menu's version has the swaps for their food needs, so it costs what the Meals page says
                const fitted = menu.get(x.id);
                const cost = fitted && !unpriced(Object.keys(fitted.uses), pricing).length && `about ${money(costPerPerson(fitted, pricing), pricing.currency)} each`;
                return (
                  <li key={x.id} className="rate">
                    <span>
                      {x.name}
                      <small>{[x.own && "Your recipe", x.mins && `${x.mins} min`, cost, !fitted && "doesn't fit your food needs"].filter(Boolean).join(", ")}</small>
                    </span>
                    <RatingButtons recipeId={x.id} name={x.name} rating={ratings[x.id]} />
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
