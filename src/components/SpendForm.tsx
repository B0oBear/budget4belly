import { useState, type FormEvent } from "react";
import { addExpense, CATEGORIES } from "../server/planner";
import { Dialog } from "./Dialog";
import { ErrorLine, toMinor, useRun } from "./ui";

/** A button that opens the form. */
export function AddSpending({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Add spending</button>
      {open && (
        <Dialog label="Add spending" onClose={() => setOpen(false)}>
          {(close) => (
            <div className="stack">
              <div className="split">
                <h2>Add spending</h2>
                <button className="link" onClick={close}>Close</button>
              </div>
              <SpendForm today={today} onAdded={close} />
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}

function SpendForm({ today, onAdded }: { today: string; onAdded?: () => void }) {
  const { run, busy, error } = useRun();
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (await run(() => addExpense({ data: { date: f.get("date"), category: f.get("category"), note: f.get("note"), amount: toMinor(f.get("amount")) } }))) {
      form.reset();
      onAdded?.();
    }
  }
  return (
    <form className="spend" onSubmit={onSubmit}>
      <label>Amount<input name="amount" inputMode="decimal" required placeholder="4.50" /></label>
      <label>Category<select name="category" defaultValue="Eating out">{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Note (optional)<input name="note" maxLength={100} /></label>
      <label>Date<input name="date" type="date" required defaultValue={today} /></label>
      <button disabled={busy}>Add spending</button>
      <ErrorLine error={error} />
    </form>
  );
}
