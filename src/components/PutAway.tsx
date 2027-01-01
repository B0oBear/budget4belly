import { useState, type FormEvent } from "react";
import { search } from "../lib/exchanges";
import { amount, baseId, type Items, type ShopItem } from "../lib/food";
import { foodOf, HOUSEHOLD, type Kept, type KitchenEvent, lastTopUp, placeFor, sameTitle } from "../lib/kitchen";
import type { Extra } from "../lib/offline";
import { parseQty } from "../lib/recipes";
import { putAway } from "../server/planner";
import { Dialog } from "./Dialog";
import { ErrorLine, useRun } from "./ui";

/** Puts what's been ticked off the list in their kitchen. `bought` and `extras` are what hasn't gone in yet, and `waiting` means some ticks haven't reached the server. */
export function PutAway({ week, bought, extras, kitchen, log, items, waiting }: {
  week: string; bought: ShopItem[]; extras: Extra[]; kitchen: Kept[]; log: KitchenEvent[]; items: Items; waiting: boolean;
}) {
  const { run, busy, error } = useRun();
  const [open, setOpen] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const n = bought.length + extras.length;
  if (!n) return null;
  /** What an extra is: something they have a place for already, a food we know by that name, or just its name. */
  const rows = extras.map((e) => {
    const had = kitchen.find((k) => sameTitle(k.name, e.title));
    const food = had ? foodOf(had, items) : search(e.title, items, () => true).find((f) => sameTitle(f.name, e.title)) ?? null;
    const item = had ? (food ? had.item : null) : food?.id ?? null;
    const usual = food ? food.pack : lastTopUp({ item: null, name: e.title }, log) ?? 1;
    return { e, food, item, usual, known: !!had || !!food || HOUSEHOLD.some(([h]) => sameTitle(h, e.title)), place: had?.place ?? (food ? placeFor(food) : HOUSEHOLD.find(([h]) => sameTitle(h, e.title))?.[1] ?? "Other") };
  });
  async function onSubmit(ev: FormEvent<HTMLFormElement>, close: () => void) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const chosen = rows.filter(({ e }) => f.has(`extra ${e.id}`)).map(({ e, item, place }) => ({ id: e.id, item, place, qty: parseQty(f.get(`qty ${e.id}`)) }));
    if (chosen.some((c) => !(c.qty > 0))) return setWrong("Enter amounts like 4, 1.5 or 500");
    const foods = bought.map((i) => i.ing.id).filter((id) => f.has(`item ${id}`));
    setWrong(null);
    const left = { items: bought.map((i) => i.ing.id).filter((id) => !foods.includes(id)), extras: extras.map((e) => ({ id: e.id })).filter(({ id }) => !chosen.some((c) => c.id === id)) };
    if (await run(() => putAway({ data: { week, items: foods, extras: chosen, left } }))) close();
  }
  return (
    <>
      <div className="stack tight">
        <p>You've ticked off {n} {n === 1 ? "thing" : "things"} that {n === 1 ? "isn't" : "aren't"} in your kitchen list yet.</p>
        <div><button type="button" disabled={waiting} onClick={() => setOpen(true)}>Put the shopping away</button></div>
        {waiting && <p className="muted small">You can do this once your ticks have been sent.</p>}
      </div>
      {open && (
        <Dialog label="Put the shopping away" onClose={() => setOpen(false)}>
          {(close) => (
            <form className="form" onSubmit={(e) => onSubmit(e, close)}>
              <div className="split">
                <h2>Put the shopping away</h2>
                <button type="button" className="link" onClick={close}>Close</button>
              </div>
              <p className="muted">This adds to what's on your Kitchen page. Untick anything you don't want there, and we won't ask about it again.</p>
              <ul className="lines">
                {bought.map((i) => (
                  <li key={i.ing.id}>
                    <label className="tick"><input type="checkbox" name={`item ${i.ing.id}`} defaultChecked /><span>{foodOf({ item: baseId(i.ing.id, items) }, items)?.name ?? i.ing.name}<small>{amount(i.packs * i.ing.pack, i.ing.unit)}</small></span></label>
                  </li>
                ))}
                {rows.map(({ e, food, usual, known, place }) => (
                  <li key={e.id}>
                    <label className="tick"><input type="checkbox" name={`extra ${e.id}`} defaultChecked={known} /><span>{e.title}<small>{place}</small></span></label>
                    <input className="qty" name={`qty ${e.id}`} defaultValue={usual} maxLength={10} aria-label={`How ${food ? "much" : "many"} ${e.title}${food?.unit ? `, in ${food.unit}` : ""}`} />
                    {food?.unit && <small>{food.unit}</small>}
                  </li>
                ))}
              </ul>
              <ErrorLine error={wrong ?? error} />
              <div className="row"><button disabled={busy}>{busy ? "Saving…" : "Done"}</button></div>
            </form>
          )}
        </Dialog>
      )}
    </>
  );
}
