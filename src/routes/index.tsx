import { createFileRoute, Link } from "@tanstack/react-router";
import { PriceCredit } from "../components/PriceCredit";
import { costPerPerson, money, nutrition, RECIPES } from "../lib/food";
import { householdOf } from "../lib/eaters";
import { getBasePrices } from "../server/basePrices";

export const Route = createFileRoute("/")({
  // where deleting an account ends up
  validateSearch: (s: Record<string, unknown>): { deleted?: true } => (s.deleted === true ? { deleted: true } : {}),
  loader: () => getBasePrices(),
  component: Home,
});

function Home() {
  const { user } = Route.useRouteContext();
  const base = Route.useLoaderData();
  const { deleted } = Route.useSearch();
  const uk = { currency: "GBP" as const, prices: {}, base, items: {} };
  const { size } = householdOf({ people: 1, eaters: null });
  const cheapest = RECIPES.filter((x) => x.slot === "dinner").map((x) => ({ x, cost: costPerPerson(x, uk, size) })).sort((a, b) => a.cost - b.cost).slice(0, 5);
  return (
    <main className="page">
      {deleted && !user && <p className="note" role="status">Your account and everything in it has been deleted.</p>}
      <section className="hero">
        <div>
          <h1>Budget for Your Belly</h1>
          <p className="lead">
            Tell us what you can eat and what you can spend, get seven days of healthy meals that fit it, and put what you don't spend towards something you want.
          </p>
          {user ? (
            <Link to="/dashboard" className="button">Open your planner</Link>
          ) : (
            <div className="row">
              <Link to="/signup" className="button">Start planning</Link>
              <Link to="/login" className="button secondary">Sign in</Link>
            </div>
          )}
        </div>
        <img src="/logo.webp" alt="Budget for Your Belly logo: a cartoon stomach with a hungry, rumbling face" width={360} height={360} />
      </section>
      <section className="card">
        <h2>Five of the cheapest dinners</h2>
        <ul className="lines">
          {cheapest.map(({ x, cost }) => (
            <li key={x.id}>
              <span>{x.name}<small>{x.mins} min, {nutrition([x], {}, size).portions} portions of veg</small></span>
              <strong>{money(cost, "GBP")}</strong>
            </li>
          ))}
        </ul>
        <p className="muted small">Estimated cost per person, on 2,000 kcal a day, for the amount of each pack you use. You can enter your own shop's prices.</p>
        <PriceCredit base={base} />
      </section>
      <p className="muted small"><Link to="/privacy">Privacy: what we keep about you, and why</Link></p>
    </main>
  );
}
