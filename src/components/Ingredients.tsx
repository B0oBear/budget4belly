import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_AMOUNT, options, sameAmount, search, usualAmount } from "../lib/exchanges";
import { amount, baseId, ingredient, money, packPrice, type Part, type Pricing, type Recipe, toMeasure, unpriced } from "../lib/food";
import { type FoodNeeds, suits } from "../lib/needs";
import { parseQty, showQty } from "../lib/recipes";
import { setAddition, setExchange } from "../server/planner";
import { ErrorLine, useRun } from "./ui";

const FIRST = 20;
const measure = (q: number, unit: string) => amount(toMeasure(q, unit), unit === "items" ? "" : unit);

/** A recipe's ingredients for this many portions, each with a button to have something else instead, and foods they've added. `serves` says who that's for. */
export function Ingredients({ recipe, portions, serves, needs, pricing }: { recipe: Recipe; portions: number; serves: string; needs: FoodNeeds; pricing: Pricing }) {
  const [open, setOpen] = useState<string | null>(null);
  /** The added food being changed, or "" to add one. */
  const [adding, setAdding] = useState<string | null>(null);
  // the usual Undo message would be behind the recipe's dialog, where it can't be pressed
  const [removed, setRemoved] = useState<{ id: string; q: number } | null>(null);
  const { run, busy, error } = useRun();
  const { items } = pricing;
  const lower = (id: string) => ingredient(id, items).name.toLowerCase();
  const parts: Part[] = recipe.parts ?? Object.entries(recipe.uses).map(([id, q]) => ({ id, from: id, q }));
  const say = ({ id, q }: { id: string; q: number }, exact = false) => {
    const { unit, name } = ingredient(id, items);
    // "2 eggs" already says what it is; "150g" and "2 slices" don't
    const named = unit.length > 2 && name.toLowerCase().includes(unit);
    return `${exact ? amount(q * portions, unit === "items" ? "" : unit) : measure(q * portions, unit)}${named ? "" : ` ${name.toLowerCase()}`}`;
  };
  const rows = recipe.lines
    ? recipe.lines.map((l) => {
      const part: Part = { id: l.id, from: l.from ?? l.id, q: l.q, mine: l.mine };
      return { part, text: l.mine ? l.id && say(part) : `${showQty(l.qty * portions, l.unit)} ${l.name}` };
    })
    // ones their food needs leave out are in the note above
    : parts.filter((p) => p.id || p.mine).map((part) => ({ part, text: part.id && say(part) }));
  const added = recipe.added ?? [];
  const opened = parts.find((p) => p.from === open);
  return (
    <>
      <ul className="plain ingredients">
        {rows.map(({ part, text }, i) => (
          <li key={i}>
            <span>
              {text || <>No {lower(part.from)}</>}
              {part.mine && <small>{part.id ? `Your swap for ${lower(part.from)}` : "You left this out"}</small>}
            </span>
            <button type="button" className="link quiet" aria-label={`Swap ${lower(part.id || part.from)}`} onClick={() => setOpen(part.from)}>Swap</button>
          </li>
        ))}
        {added.map((a) => (
          <li key={`added ${a.id}`}>
            <span>{say(a, true)}<small>You added this</small></span>
            <button type="button" className="link quiet" aria-label={`Change ${lower(a.id)}`} onClick={() => setAdding(a.id)}>Change</button>
          </li>
        ))}
      </ul>
      {removed && !added.some((a) => a.id === removed.id) && (
        <p role="status">
          Took out the {lower(removed.id)}.{" "}
          <button type="button" className="link" disabled={busy} onClick={() => run(() => setAddition({ data: { recipeId: recipe.id, item: removed.id, qty: removed.q } }))}>Undo</button>
        </p>
      )}
      <ErrorLine error={error} />
      <div className="row ingredient-actions">
        <button type="button" className="secondary small" onClick={() => setAdding("")}>Add an ingredient</button>
        {(added.length > 0 || parts.some((p) => p.mine)) && <Link to="/recipes" search={{ copy: recipe.id }} className="button secondary small">Save as a new recipe</Link>}
      </div>
      {adding !== null && (
        <AddPicker recipe={recipe} start={adding} portions={portions} serves={serves} needs={needs} pricing={pricing} onRemoved={setRemoved} onClose={() => setAdding(null)} />
      )}
      {opened && (
        <SwapPicker key={opened.from} recipe={recipe} part={opened} portions={portions} needs={needs} pricing={pricing}
          canLeaveOut={parts.some((p) => p.id && p.from !== opened.from)} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

/** Picks what to use instead of one ingredient, and saves it for every time they have this recipe. */
function SwapPicker({ recipe, part, portions, needs, pricing, canLeaveOut, onClose }: {
  recipe: Recipe; part: Part; portions: number; needs: FoodNeeds; pricing: Pricing; canLeaveOut: boolean; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { run, busy, error } = useRun();
  const [typed, setTyped] = useState("");
  const { items } = pricing;
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const name = ingredient(part.from, items).name.toLowerCase();
  // how much the recipe has, before any exchange
  const had = part.mine && part.id ? sameAmount(part.id, part.from, part.q, items) ?? 0 : part.q;
  const fits = suits(needs, items);
  const found = options(part.from, typed, items, fits).filter((i) => i.id !== part.id);
  const shown = found.slice(0, FIRST);
  const known = sameAmount(part.from, "oil", 1, items) !== null;
  const save = async (instead: string | null) => {
    if (await run(() => setExchange({ data: { recipeId: recipe.id, item: baseId(part.from, items), instead } }))) ref.current?.close();
  };
  return (
    // React passes a dialog's close on to the dialog it's in, which would close the recipe too
    <dialog ref={ref} className="lookup" aria-labelledby="swap-title" onClose={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="split">
        <h2 id="swap-title">Swap the {name}</h2>
        <button type="button" className="link" onClick={() => ref.current?.close()}>Close</button>
      </div>
      <p className="muted small">This changes {recipe.name} every time you have it, along with its cost, nutrition and shopping list. The method stays the same.</p>
      <ErrorLine error={error} />
      {(part.mine || canLeaveOut) && (
        <div className="row">
          {part.mine && <button type="button" className="secondary" disabled={busy} onClick={() => save(null)}>Go back to {name}</button>}
          {canLeaveOut && part.id && <button type="button" className="secondary" disabled={busy} onClick={() => save("")}>Leave it out</button>}
        </div>
      )}
      {known ? (
        <>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} aria-label="Search for a food to use instead" placeholder="Search for a food" />
          {shown.length > 0 ? (
            <ul className="picks">
              {shown.map((i) => {
                const q = (sameAmount(part.from, i.id, had, items) ?? 0) * portions;
                return (
                  <li key={i.id}>
                    <button type="button" className="pick" disabled={busy} onClick={() => save(i.id)}>
                      <span>{i.name}<small>{measure(q, i.unit)}</small></span>
                      <span>{unpriced([i.id], pricing).length ? "" : money(Math.round((q / i.pack) * packPrice(i.id, pricing)), pricing.currency)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <p>{typed.trim() ? "We don't have a food with that name that fits your food needs." : "Search for what you'd rather have."}</p>}
          {found.length > shown.length && <p className="muted small">{found.length - shown.length} more. Type another word to narrow it down.</p>}
        </>
      ) : <p>We don't know what one of these weighs, so we can't work out how much of something else to use.</p>}
    </dialog>
  );
}

/** Picks a food to add and how much of it, and saves it for every time they have this recipe. `start` is one they've already added, to change. */
function AddPicker({ recipe, start, portions, serves, needs, pricing, onRemoved, onClose }: {
  recipe: Recipe; start: string; portions: number; serves: string; needs: FoodNeeds; pricing: Pricing; onRemoved: (a: { id: string; q: number }) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { run, busy, error } = useRun();
  const [wrong, setWrong] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [id, setId] = useState(start);
  const { items } = pricing;
  const had = recipe.added?.find((a) => a.id === id);
  /** How much to start from: what they have now, or what our recipes usually use. */
  const startQty = (id: string) => {
    const now = recipe.added?.find((a) => a.id === id)?.q;
    if (now) return String(+(now * portions).toFixed(2));
    const usual = usualAmount(id);
    return usual ? String(toMeasure(usual * portions, ingredient(id, items).unit)) : "";
  };
  const [qty, setQty] = useState(() => (start ? startQty(start) : ""));
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const food = id ? ingredient(id, items) : null;
  const name = food?.name.toLowerCase();
  const total = parseQty(qty);
  const found = search(typed, items, suits(needs, items));
  const shown = found.slice(0, FIRST);
  const pick = (next: string) => {
    setWrong(null);
    setId(next);
    if (next) setQty(startQty(next));
  };
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const q = total / portions;
    if (!(q > 0 && q <= MAX_AMOUNT)) return setWrong("Enter an amount like 250, 1.5 or 1/2");
    setWrong(null);
    if (await run(() => setAddition({ data: { recipeId: recipe.id, item: id, qty: q } }))) ref.current?.close();
  }
  async function remove() {
    if (!had || !(await run(() => setAddition({ data: { recipeId: recipe.id, item: id, qty: null } })))) return;
    onRemoved(had);
    ref.current?.close();
  }
  return (
    // see SwapPicker
    <dialog ref={ref} className="lookup" aria-labelledby="add-title" onClose={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="split">
        <h2 id="add-title">{!food ? "Add an ingredient" : had ? `Change the ${name}` : `Add ${name}`}</h2>
        <button type="button" className="link" onClick={() => ref.current?.close()}>Close</button>
      </div>
      <p className="muted small">This changes {recipe.name} every time you have it, along with its cost, nutrition and shopping list. Nobody else's changes, and the method stays the same.</p>
      <ErrorLine error={wrong ?? error} />
      {food ? (
        <form className="form" onSubmit={onSubmit}>
          <label>
            Amount for {serves}{food.unit && food.unit !== "items" && `, in ${food.unit}`}
            <input key={id} value={qty} onChange={(e) => setQty(e.target.value)} inputMode={food.unit === "g" || food.unit === "ml" ? "decimal" : "text"} maxLength={10} required autoFocus />
            {total > 0 && !unpriced([id], pricing).length && <small>About {money(Math.round((total / food.pack) * packPrice(id, pricing)), pricing.currency)}</small>}
          </label>
          <div className="row">
            <button type="submit" disabled={busy}>{busy ? "Saving…" : had ? "Save amount" : "Add to recipe"}</button>
            {had && <button type="button" className="secondary" disabled={busy} onClick={remove}>Take it out</button>}
            {!start && <button type="button" className="secondary" disabled={busy} onClick={() => pick("")}>Choose another</button>}
          </div>
        </form>
      ) : (
        <>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} aria-label="Search for a food to add" placeholder="Search for a food, like beef mince" autoFocus />
          {shown.length > 0 && (
            <ul className="picks">
              {shown.map((i) => (
                <li key={i.id}>
                  <button type="button" className="pick" onClick={() => pick(i.id)}>
                    <span>{i.name}{recipe.added?.some((a) => a.id === i.id) && <small>You've added this. Change how much</small>}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {typed.trim() && !found.length && <p>We don't have a food with that name that fits your food needs.</p>}
          {found.length > shown.length && <p className="muted small">{found.length - shown.length} more. Type another word to narrow it down.</p>}
        </>
      )}
    </dialog>
  );
}
