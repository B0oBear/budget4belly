import { useEffect, useRef, useState } from "react";
import type { FoodPeriod, Range } from "../lib/budget";
import { addDays, shortDate } from "../lib/plan";
import { setWeekBudget } from "../server/planner";
import { ErrorLine, fromMinor, toMinor, toMinorOrNil, useRun } from "./ui";
import { UserError } from "../lib/userError";

/** One amount, or between two. Read the result with `readRange`. `optional` lets them be left blank, which means no budget. */
export function BudgetFields({ value, optional = false }: { value?: Range; optional?: boolean }) {
  const [range, setRange] = useState(!!value?.min);
  return (
    <>
      <div className="choices" role="radiogroup" aria-label="Kind of budget">
        <label className="choice">
          <input type="radio" name="budgetKind" value="one" checked={!range} onChange={() => setRange(false)} />
          <span>One amount</span>
        </label>
        <label className="choice">
          <input type="radio" name="budgetKind" value="range" checked={range} onChange={() => setRange(true)} />
          <span>Between two amounts</span>
        </label>
      </div>
      <div className="row">
        {range && (
          <label className="grow">
            From
            <input name="budgetMin" inputMode="decimal" required={!optional} defaultValue={value?.min ? fromMinor(value.min) : ""} />
          </label>
        )}
        <label className="grow">
          {range ? "To" : "Most to spend"}
          <input name="budgetMax" inputMode="decimal" required={!optional} defaultValue={value?.max ? fromMinor(value.max) : ""} />
        </label>
      </div>
    </>
  );
}

export function readRange(f: FormData, optional = false): Range {
  const read = optional ? toMinorOrNil : toMinor;
  const max = read(f.get("budgetMax"));
  const min = f.get("budgetKind") === "range" ? read(f.get("budgetMin")) : 0;
  if (max < 1 && !optional) throw new UserError("Enter a budget above zero");
  if (min > max) throw new UserError("The first amount should be lower than the second");
  return { min: min === max ? 0 : min, max };
}

export function BudgetDialog(props: { week: string; value: Range; own: boolean; period: FoodPeriod; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { run, busy, error } = useRun();
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const { week } = props;
  const monthly = props.period === "month";
  return (
    <dialog ref={ref} onClose={props.onClose} aria-labelledby="budget-title">
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (await run(() => setWeekBudget({ data: { week, ...readRange(f), every: f.get("scope") === "every" } }))) ref.current?.close();
        }}
      >
        <div className="split">
          <h2 id="budget-title">Set your budget</h2>
          <button type="button" className="link" onClick={() => ref.current?.close()}>Close</button>
        </div>
        <p className="muted">Food for {shortDate(week)} to {shortDate(addDays(week, 6))}</p>
        <BudgetFields value={props.value} />
        {monthly ? <p className="muted">Just for this week. Your monthly budget stays the same, so the other weeks get a bit more or less.</p> : <div className="choices" role="radiogroup" aria-label="Which weeks">
          <label className="choice"><input type="radio" name="scope" value="week" defaultChecked /><span>Just this week</span></label>
          <label className="choice"><input type="radio" name="scope" value="every" /><span>My usual week<small>Used for every week you haven't set separately</small></span></label>
        </div>}
        <ErrorLine error={error} />
        <div className="row">
          <button disabled={busy}>{busy ? "Saving…" : "Save budget"}</button>
          {props.own && (
            <button
              type="button" className="secondary" disabled={busy}
              onClick={async () => {
                if (await run(() => setWeekBudget({ data: { week, clear: true } }))) ref.current?.close();
              }}
            >
              {monthly ? "Go back to an even share of the month" : "Go back to my usual budget"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
