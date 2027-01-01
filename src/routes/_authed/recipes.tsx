import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { MealsList } from "../../components/MealsList";
import { RecipeForm } from "../../components/RecipeForm";
import { RecipeImport } from "../../components/RecipeImport";
import { ErrorLine, fromMinor, list, toMinor, useRun } from "../../components/ui";
import { categoryOf } from "../../lib/categories";
import { householdOf } from "../../lib/eaters";
import { costPerPerson, customIn, ingredient, money, RECIPES, unpriced } from "../../lib/food";
import { foodAtHome } from "../../lib/kitchen";
import { loadPlanner } from "../../lib/load";
import { clashes, menuFor } from "../../lib/needs";
import { useSaveList } from "../../lib/offlineStore";
import { copyRecipe, ownId, toRecipe, type OwnRecipe } from "../../lib/recipes";
import type { WebRecipe } from "../../lib/webRecipe";
import { deleteRecipe, setPrice } from "../../server/planner";

export const Route = createFileRoute("/_authed/recipes")({
  /** `copy` is the recipe to start a new one from, with this person's changes in it. */
  validateSearch: (s: Record<string, unknown>): { copy?: string } => (typeof s.copy === "string" ? { copy: s.copy } : {}),
  loader: ({ context }) => loadPlanner(context.user.id),
  head: () => ({ meta: [{ title: "Recipes | Budget for Your Belly" }] }),
  component: Recipes,
});

function Recipes() {
  const d = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  const { copy } = Route.useSearch();
  const router = useRouter();
  // swapping or adding an ingredient changes what to buy
  useSaveList(d);
  const { run, busy, error } = useRun();
  const [view, setView] = useState<"list" | "add" | "import" | { draft: WebRecipe } | OwnRecipe>("list");
  const pricing = { currency: d.settings.currency, prices: d.prices, base: d.base, items: d.items };
  const show = (v: typeof view) => {
    setView(v);
    window.scrollTo(0, 0);
  };
  const back = () => show("list");

  const household = householdOf(d.settings);
  const menu = menuFor(d.needs, d.own, d.items, d.exchanges);
  const all = d.own.map((row) => ({ row, x: toRecipe(row, d.items) }));
  const plain = copy === undefined ? undefined : RECIPES.find((x) => x.id === copy) ?? all.find(({ x }) => x.id === copy)?.x;
  if (plain && view === "list") {
    const from = menu.get(plain.id) ?? clashes(d.needs, plain, d.items, d.exchanges).recipe;
    const servings = all.find(({ x }) => x.id === plain.id)?.row.servings ?? household.people;
    const done = () => router.navigate({ to: "/recipes", search: {}, replace: true });
    return (
      <main className="page medium">
        <h1>Save as a new recipe</h1>
        <div className="note">
          <p>This starts from {plain.name} with your changes in it. The steps are the original ones, so change them to match{from.added && <>, like when to add the {list(from.added.map((a) => ingredient(a.id, d.items).name.toLowerCase()))}</>}.</p>
          {household.size !== 1 && <p>The amounts are for {servings} standard {servings === 1 ? "serving" : "servings"}, so they're not the ones you just saw. We scale them to your household's appetite, as with any recipe.</p>}
          <p>{plain.name} stays on your list too, just as you have it now.{user.owner && " Everyone who uses the app will be able to see and plan the new recipe."}</p>
        </div>
        <RecipeForm key={plain.id} copy={copyRecipe(from, d.items, servings)} categories={d.own.flatMap((x) => x.category ?? [])} items={d.items} base={d.base}
          onDone={done} onCancel={() => (router.history.canGoBack() ? router.history.back() : done())} />
      </main>
    );
  }

  if (view !== "list") {
    const draft = typeof view === "object" && "draft" in view ? view.draft : undefined;
    const recipe = typeof view === "object" && !("draft" in view) ? view : undefined;
    return (
      <main className="page medium">
        <h1>{view === "import" ? "Import recipes" : recipe ? "Change a recipe" : "Add a recipe"}</h1>
        {view === "import" ? <RecipeImport own={d.own.filter((x) => !x.shared)} owner={user.owner} onRead={(draft) => show({ draft })} onDone={back} />
          : <RecipeForm categories={d.own.flatMap((x) => x.category ?? [])} items={d.items} base={d.base} recipe={recipe} draft={draft} onDone={back} />}
      </main>
    );
  }

  const atHome = foodAtHome(d.kitchen, d.items, d.today);
  const home = Object.values(atHome).some((q) => q > 0) ? atHome : null;
  const mine = all.filter(({ row }) => !row.shared);
  const custom = [...new Set(mine.flatMap(({ x }) => customIn(x)))].sort();
  /** Why plans skip a recipe, if they do. */
  const status = (x: (typeof mine)[number]["x"]) => {
    const fitted = menu.get(x.id);
    if (!fitted) return `Off the menu: ${list(clashes(d.needs, x, d.items, d.exchanges).names).toLowerCase()} doesn't fit your food needs.`;
    if (fitted.unchecked) return `We can't check ${list(fitted.unchecked)} against your food needs, so only you can add this to a week.`;
    if (unpriced(Object.keys(fitted.uses), pricing).length) return x.slot === "snack" ? "Needs prices before we can count what it costs." : "Needs prices before we can plan it for you. You can still add it to a week yourself.";
    return null;
  };

  return (
    <main className="page">
      <div className="split">
        <h1>Recipes</h1>
        <div className="row">
          <button onClick={() => show("add")}>Add a recipe</button>
          <button className="secondary" onClick={() => show("import")}>Import recipes</button>
        </div>
      </div>
      <ErrorLine error={error} />
      <MealsList tags={d.tags} exchanges={d.exchanges} own={all.map(({ x }) => x)} menu={menu} ratings={d.ratings} pricing={pricing} needs={d.needs} household={household} home={home} />
      <section className="card">
        <h2>Your recipes</h2>
        <p className="muted">{user.owner ? "Everyone who uses the app can see and plan these. Only you can change them." : "Only you can see these."}</p>
        {mine.length === 0 ? (
          <p>Nothing here yet. Recipes you add join ours when you plan a week, and go on the shopping list like any other.</p>
        ) : (
          <ul className="lines">
            {mine.map(({ row, x }) => {
              const fitted = menu.get(x.id) ?? x;
              const missing = unpriced(Object.keys(fitted.uses), pricing).length > 0;
              const note = status(x);
              return (
                <li key={row.id}>
                  <span>
                    {row.name}
                    <small>{row.slot}, {categoryOf(x)}, serves {row.servings}{row.mins && `, ${row.mins} min`}{!missing && `, about ${money(costPerPerson(fitted, pricing, household.size), pricing.currency)} each`}</small>
                    {note && <small>{note}</small>}
                  </span>
                  <button className="link" onClick={() => show(row)} aria-label={`Change ${row.name}`}>Change</button>
                  <button className="link quiet" disabled={busy} aria-label={`Delete ${row.name}`}
                    onClick={() => confirm(`Delete ${row.name}? It will come off ${user.owner ? "everyone's plans" : "any week it's planned for"}.`) && run(() => deleteRecipe({ data: { id: row.id } }))}>Delete</button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {custom.length > 0 && (
        <section className="card">
          <h2>Prices for your ingredients</h2>
          <p className="muted">We don't have prices for these. Shelf labels usually show the price per 100g or per kg: divide a per kg price by 10.</p>
          <ul className="lines">
            {custom.map((id) => {
              const { name, pack, unit } = ingredient(id, d.items);
              const price = d.prices[id];
              return (
                <li key={id}>
                  <span>{name}</span>
                  <form
                    key={price} className="row price"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = String(new FormData(e.currentTarget).get("price") ?? "").trim();
                      run(async () => setPrice({ data: { item: id, price: v ? toMinor(v) : null } }));
                    }}
                  >
                    <input name="price" inputMode="decimal" defaultValue={price === undefined ? "" : fromMinor(price)} aria-label={`Price of ${name} ${unit ? `per ${pack}${unit}` : "each"}`} />
                    <small>{unit ? `per ${pack}${unit}` : "each"}</small>
                    <button className="small secondary" disabled={busy}>Save</button>
                  </form>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}
