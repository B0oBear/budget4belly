import { useState, type FormEvent } from "react";
import { amount, CURRENCIES, type Currency, type Items } from "../lib/food";
import { foodOf, type Kept, type KeptInput, type Place, PLACES, showDays } from "../lib/kitchen";
import { parseQty } from "../lib/recipes";
import { deleteKept, saveKept } from "../server/kitchen";
import { Dialog } from "./Dialog";
import { ErrorLine, fromMinor, toMinor, useRun } from "./ui";
import { useUndo } from "./Undo";

const WEEKS = [1, 2, 3, 4, 6, 8, 12, 26];
const show = (n: number) => String(+n.toFixed(2));

/** Adds something they have at home, or changes it when it has an id. A null `qty` is for them to fill in. `onThrow` is for saying they threw some away. */
export function KeptForm({ start, items, currency, onThrow, onClose }: { start: Omit<KeptInput, "qty"> & { id?: number; qty: number | null }; items: Items; currency: Currency; onThrow?: () => void; onClose: () => void }) {
  const { run, busy, error } = useRun();
  const offerUndo = useUndo();
  const [wrong, setWrong] = useState<string | null>(null);
  const food = foodOf(start, items);
  const measured = food?.unit === "g" || food?.unit === "ml";
  const unit = measured ? `, in ${food.unit}` : "";
  const days = start.lasts;

  async function onSubmit(e: FormEvent<HTMLFormElement>, close: () => void) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const typed = String(f.get("low") ?? "").trim();
    const qty = parseQty(f.get("qty"));
    const low = typed ? parseQty(typed) : null;
    if (!(qty >= 0) || (low !== null && !(low >= 0))) return setWrong("Enter amounts like 250, 1.5 or 1/2");
    setWrong(null);
    const kept: KeptInput = { name: food?.name ?? String(f.get("name")), item: food ? start.item : null, place: f.get("place") as Place, qty, low, lasts: Number(f.get("lasts")) || null,
      useBy: String(f.get("useBy") ?? "") || null, price: null };
    const cost = String(f.get("price") ?? "").trim();
    if (await run(async () => saveKept({ data: { id: start.id ?? null, kept: { ...kept, price: cost ? toMinor(cost) : null } } }))) close();
  }
  return (
    <Dialog label={start.id ? `Change ${start.name}` : "Add to your kitchen"} onClose={onClose}>
      {(close) => (
        <form className="form" onSubmit={(e) => onSubmit(e, close)}>
          <div className="split">
            <h2>{start.id ? start.name : food ? `Add ${food.name.toLowerCase()}` : "Add something"}</h2>
            <button type="button" className="link" onClick={close}>Close</button>
          </div>
          {!food && <label>Name<input name="name" defaultValue={start.name} required maxLength={60} /></label>}
          <div className="fields">
            <label>{measured ? "How much" : "How many"} you've got{unit}
              <input name="qty" defaultValue={start.qty === null ? "" : show(start.qty)} inputMode={measured ? "decimal" : "text"} required maxLength={10} autoFocus />
            </label>
            <label>Where you keep it
              <select name="place" defaultValue={start.place}>{PLACES.map((p) => <option key={p}>{p}</option>)}</select>
            </label>
          </div>
          {food && <small>A pack is usually {amount(food.pack, food.unit)}. A rough guess is fine.</small>}
          <div className="fields">
            <label>Use by (optional)<input name="useBy" type="date" defaultValue={start.useBy ?? ""} /></label>
            {!food && <label>What a top-up costs, in {CURRENCIES[currency].label.split(" ")[0]} (optional)<input name="price" inputMode="decimal" defaultValue={start.price === null ? "" : fromMinor(start.price)} placeholder="4.50" /></label>}
          </div>
          {food && <small>With a date, plans only use it in meals by then.</small>}
          <h3>Remind me to top it up</h3>
          <div className="fields">
            <label>When I'm down to{unit}
              <input name="low" defaultValue={start.low === null ? "" : show(start.low)} inputMode={measured ? "decimal" : "text"} maxLength={10} placeholder="No reminder" />
            </label>
            <label>Or after
              <select name="lasts" defaultValue={days ?? ""}>
                <option value="">No reminder</option>
                {days !== null && !WEEKS.includes(days / 7) && <option value={days}>{showDays(days)}</option>}
                {WEEKS.map((n) => <option key={n} value={n * 7}>{showDays(n * 7)}</option>)}
              </select>
            </label>
          </div>
          <small>A time is easier for things you don't count, like toilet roll. It starts again when you top up. Reminders show here, on This week and on Shopping.</small>
          <ErrorLine error={wrong ?? error} />
          <div className="row">
            <button disabled={busy}>{busy ? "Saving…" : start.id ? "Save" : "Add it"}</button>
            {start.id !== undefined && (
              <button type="button" className="secondary" disabled={busy} onClick={async () => {
                if (await run(async () => offerUndo(`${start.name} removed`, await deleteKept({ data: { id: start.id } })))) close();
              }}>Remove from the list</button>
            )}
            {onThrow && start.id !== undefined && <button type="button" className="link" onClick={() => { close(); onThrow(); }}>Threw some away</button>}
          </div>
        </form>
      )}
    </Dialog>
  );
}

/** What the form starts with for something they already have. */
export const keptStart = ({ id, name, item, place, qty, low, lasts, useBy, price }: Kept) => ({ id, name, item, place, qty, low, lasts, useBy, price });
