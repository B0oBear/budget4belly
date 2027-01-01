import type { Batch } from "../lib/advice";
import type { Slot } from "../lib/food";
import type { Planner } from "../lib/load";
import { dayName } from "../lib/plan";
import { cookMeal } from "../server/planner";
import { ErrorLine, list, useRun } from "./ui";

/** Says a planned meal's been cooked, which takes its food out of their kitchen. Nothing shows until there's a kitchen to take it from. */
export function CookedButton({ d, date, slot, batch }: { d: Planner; date: string; slot: Slot; batch?: Batch }) {
  const { run, busy, error } = useRun();
  const meal = d.meals.find((m) => m.date === date && m.slot === slot);
  if (!meal || batch?.from || date > d.today || (!meal.cooked && !d.kitchen.length)) return null;
  const set = (cooked: boolean) => run(() => cookMeal({ data: { date, slot, cooked } }));
  return (
    <div className="stack tight cooked">
      {meal.cooked ? (
        <p role="status"><strong>Cooked.</strong> What it used is out of your kitchen. <button type="button" className="link" disabled={busy} onClick={() => set(false)}>Undo</button></p>
      ) : (
        <div><button type="button" className="secondary small" disabled={busy} onClick={() => set(true)}>I've cooked this{batch?.feeds && `, with enough for ${list(batch.feeds.map(dayName))}`}</button></div>
      )}
      <ErrorLine error={error} />
    </div>
  );
}
