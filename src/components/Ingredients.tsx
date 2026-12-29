import { useEffect, useRef, useState } from "react";
import { options, sameAmount } from "../lib/exchanges";
import { amount, baseId, ingredient, money, packPrice, type Part, type Pricing, type Recipe, toMeasure, unpriced } from "../lib/food";
import { type FoodNeeds, suits } from "../lib/needs";
import { showQty } from "../lib/recipes";
import { setExchange } from "../server/planner";
import { ErrorLine, useRun } from "./ui";

const FIRST = 20;
const measure = (q: number, unit: string) => amount(toMeasure(q, unit), unit === "items" ? "" : unit);

/** A recipe's ingredients for this many portions, each with a button to have something else instead. */
export function Ingredients({ recipe, portions, needs, pricing }: { recipe: Recipe; portions: number; needs: FoodNeeds; pricing: Pricing }) {
  const [open, setOpen] = useState<string | null>(null);
  const { items } = pricing;
  const lower = (id: string) => ingredient(id, items).name.toLowerCase();
  const parts: Part[] = recipe.parts ?? Object.entries(recipe.uses).map(([id, q]) => ({ id, from: id, q }));
  const say = ({ id, q }: Part) => {
    const { unit, name } = ingredient(id, items);
    // "2 eggs" already says what it is; "150g" and "2 slices" don't
    const named = unit.length > 2 && name.toLowerCase().includes(unit);
    return `${measure(q * portions, unit)}${named ? "" : ` ${name.toLowerCase()}`}`;
  };
  const rows = recipe.lines
    ? recipe.lines.map((l) => {
      const part: Part = { id: l.id, from: l.from ?? l.id, q: l.q, mine: l.mine };
      return { part, text: l.mine ? l.id && say(part) : `${showQty(l.qty * portions, l.unit)} ${l.name}` };
    })
    // ones their food needs leave out are in the note above
    : parts.filter((p) => p.id || p.mine).map((part) => ({ part, text: part.id && say(part) }));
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
      </ul>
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
