import { useState } from "react";
import { amount, type Items } from "../lib/food";
import { foodOf, type Kept } from "../lib/kitchen";
import { parseQty } from "../lib/recipes";
import { throwAway } from "../server/planner";
import { Dialog } from "./Dialog";
import { ErrorLine, useRun } from "./ui";
import { useUndo } from "./Undo";

/** Asks how much of something they threw away, starting from all of it, and keeps a record. */
export function ThrowAway({ k, items, onClose }: { k: Kept; items: Items; onClose: () => void }) {
  const { run, busy, error } = useRun();
  const offerUndo = useUndo();
  const [wrong, setWrong] = useState<string | null>(null);
  const unit = foodOf(k, items)?.unit ?? "";
  return (
    <Dialog label={`Throw away ${k.name}`} onClose={onClose}>
      {(close) => (
        <form className="form" onSubmit={async (e) => {
          e.preventDefault();
          const qty = parseQty(new FormData(e.currentTarget).get("qty"));
          if (!(qty > 0)) return setWrong("Enter an amount like 250, 1.5 or 1/2");
          setWrong(null);
          if (await run(async () => offerUndo(`${k.name} thrown away`, await throwAway({ data: { id: k.id, qty } })))) close();
        }}>
          <div className="split">
            <h2>Throw away {k.name.toLowerCase()}</h2>
            <button type="button" className="link" onClick={close}>Close</button>
          </div>
          <label>{unit === "g" || unit === "ml" ? `How much, in ${unit}` : "How many"}
            <input name="qty" defaultValue={+k.qty.toFixed(2)} required maxLength={10} autoFocus />
            <small>You have {amount(k.qty, unit)}.</small>
          </label>
          <ErrorLine error={wrong ?? error} />
          <div className="row"><button disabled={busy}>{busy ? "Saving…" : "Threw it away"}</button></div>
        </form>
      )}
    </Dialog>
  );
}
