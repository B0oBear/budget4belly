import { Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useMemo } from "react";
import { cheaperSwaps, cookDouble, cupboardChecks, dailyFood, keepsDays, leftovers, NEAR, type DayChange, type PlannedWeek, whereItGoes } from "../lib/advice";
import { amount, MAIN_SLOTS, money } from "../lib/food";
import { addDays, dayName } from "../lib/plan";
import { markItem, planFromLeftovers, setDayGuide, setMeals } from "../server/planner";
import { ErrorLine, list, useRun } from "./ui";

/** The suggestion cards on the Meals page. Each shows nothing when it has nothing to suggest. */
type Props = { w: PlannedWeek };
const fmtFor = (w: PlannedWeek) => (n: number) => money(n, w.pricing.currency);

function changes({ kcal, protein, portions }: DayChange) {
  const part = (n: number, unit: string) => n !== 0 && `${n > 0 ? "+" : "−"}${Math.abs(n)}${unit}`;
  const text = [part(kcal, " kcal"), part(protein, "g protein"), part(portions, " fruit and veg")].filter(Boolean).join(", ");
  return text ? `${text} each that day` : "About the same nutrition";
}

/** What this week's overspend would come to if it were saved every week instead. */
export function SaveInsteadCard({ over, fmt }: { over: number; fmt: (n: number) => string }) {
  return (
    <section className="card">
      <h2>If you saved this instead</h2>
      <p className="muted">This week is {fmt(over)} over your budget. Put that much aside every week and you'd have:</p>
      <dl className="ahead">
        {[[3, 13], [6, 26], [12, 52]].map(([months, weeks]) => <div key={months}><dt>In {months} months</dt><dd>{fmt(over * weeks)}</dd></div>)}
      </dl>
    </section>
  );
}

export function SwapsCard({ w, max }: Props & { max: number }) {
  const { run, busy, error } = useRun();
  const { swaps, save } = useMemo(() => cheaperSwaps(w, max), [w, max]);
  const fmt = fmtFor(w);
  if (!swaps.length) return null;
  const make = (which: typeof swaps) => run(() => setMeals({ data: { meals: which.map((s) => ({ date: s.date, slot: s.slot, recipeId: s.to.id })) } }));
  return (
    <section className="card">
      <div className="split">
        <h2>Swap to save</h2>
        {swaps.length > 1 && <button disabled={busy} onClick={() => make(swaps)}>Make {swaps.length === 2 ? "both" : `all ${swaps.length}`}, save {fmt(save)}</button>}
      </div>
      <p className="muted">These take the most off your shop while keeping each day about as filling.</p>
      <ul className="lines">
        {swaps.map((s) => (
          <li key={`${s.date} ${s.slot}`} className="tip">
            <span><small>{dayName(s.date)} {s.slot}</small>{s.from.name} to <strong>{s.to.name}</strong><small>{changes(s.change)}</small></span>
            <strong>Save {fmt(s.save)}</strong>
            <button className="secondary small" disabled={busy} onClick={() => make([s])} aria-label={`Swap ${dayName(s.date)} ${s.slot} to ${s.to.name}`}>Swap</button>
          </li>
        ))}
      </ul>
      <ErrorLine error={error} />
    </section>
  );
}

export function CupboardCard({ w, userId }: Props & { userId: number }) {
  const { run, busy, error } = useRun();
  const items = useMemo(() => cupboardChecks(w), [w]);
  const fmt = fmtFor(w);
  if (!items.length) return null;
  const off = items.reduce((sum, i) => sum + (w.have.has(i.ing.id) ? i.cost : 0), 0);
  const upTo = items.reduce((sum, i) => sum + i.cost, 0);
  return (
    <details className="card">
      <summary>Check your cupboard<small>{off > 0 ? `${fmt(off)} off this shop so far` : `${items.length} ${items.length === 1 ? "item" : "items"}, up to ${fmt(upTo)} off the shop`}</small></summary>
      <p className="muted">You only need a little of each of these this week. Tick what you've got enough of and it comes off the shop.</p>
      <div className="choices">
        {items.map((i) => (
          <label key={i.ing.id} className="choice">
            <input type="checkbox" disabled={busy} checked={w.have.has(i.ing.id)} onChange={(e) => {
              const state = e.target.checked ? "have" : null;
              void run(() => markItem({ data: { userId, week: w.week, item: i.ing.id, state } }));
            }} />
            <span>{i.ing.name}<small>{fmt(i.cost)}, uses {amount(i.need, i.ing.unit)}</small></span>
          </label>
        ))}
      </div>
      <ErrorLine error={error} />
    </details>
  );
}

export function DayGuideCard({ w, show }: Props & { show: boolean }) {
  const { run, busy, error } = useRun();
  const days = useMemo(() => (show ? dailyFood(w) : []), [w, show]);
  const fmt = fmtFor(w);
  const toggle = (next: boolean) => run(() => setDayGuide({ data: { show: next } }));
  if (!show) return <div><button className="link" disabled={busy} onClick={() => toggle(true)}>Show the daily food guide</button><ErrorLine error={error} /></div>;
  return (
    <section className="card">
      <div className="split">
        <h2>Is each day enough?</h2>
        <button className="link" disabled={busy} onClick={() => toggle(false)}>Hide this guide</button>
      </div>
      <p className="muted">For {w.people > 1 ? "the average person you're feeding" : "you"}: at least 5 fruit and veg, and about {Math.round(w.kcal).toLocaleString("en-GB")} kcal. <Link to="/setup">Change who you're feeding</Link></p>
      <ul className="lines">
        {days.map((d) => {
          const gap = Math.round((w.kcal - d.kcal) / 10) * 10;
          const full = d.planned === MAIN_SLOTS.length && !d.partial;
          const note: ReactNode = d.planned === 0 ? "No meals planned"
            : d.planned < MAIN_SLOTS.length ? `${d.kcal} kcal from ${d.planned} of ${MAIN_SLOTS.length} meals`
            : d.partial ? `At least ${d.kcal} kcal. We can't count some of your own ingredients`
            : gap > NEAR ? `${d.kcal} kcal, about ${gap} short` : gap < -NEAR ? `${d.kcal} kcal, about ${-gap} over` : `${d.kcal} kcal, on target`;
          return (
            <li key={d.date} className="guide">
              <strong>{dayName(d.date)}</strong>
              <span className="portions" role="img" aria-label={`${d.portions} fruit and veg`}>
                {[0, 1, 2, 3, 4].map((k) => <i key={k} className={k < d.portions ? "on" : ""} />)}
              </span>
              <div>
                <div className="meter" aria-hidden="true"><span className={full && Math.abs(gap) > NEAR ? "over" : ""} style={{ width: `${Math.min(100, (d.kcal / w.kcal) * 100)}%` }} /></div>
                <small>{note}</small>
              </div>
              {d.snack && (
                <button className="secondary small" disabled={busy} onClick={() => run(() => setMeals({ data: { meals: [{ date: d.date, slot: "snack", recipeId: d.snack!.recipe.id }] } }))}>
                  <span>Add {d.snack.recipe.name}<small>{d.snack.adds ? `${fmt(d.snack.adds)} on the shop` : "Nothing extra to buy"}</small></span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <ErrorLine error={error} />
    </section>
  );
}

export function CookDoubleCard({ w }: Props) {
  const { run, busy, error } = useRun();
  const doubles = useMemo(() => cookDouble(w), [w]);
  const fmt = fmtFor(w);
  if (!doubles.length) return null;
  return (
    <section className="card">
      <h2>Cook once, eat twice</h2>
      <p className="muted">Less time at the cooker and less energy used. Cool what's left quickly, put it in the fridge within an hour or two, and reheat it until it's steaming hot.</p>
      <ul className="lines">
        {doubles.map((d) => (
          <li key={`${d.cook} ${d.slot}`} className="tip">
            <span>
              <strong>{d.recipe.name}</strong>
              <small>
                Make a double batch for {dayName(d.cook)} {d.slot} and eat the rest on {dayName(d.eat)}{d.instead && `, instead of ${d.instead.name}`}.
                {keepsDays(d.recipe) === 1 && " It has rice in, so eat it by the next day."}
              </small>
              <small>{[d.mins > 0 && `About ${d.mins} minutes less cooking`, d.save > 0 && `${fmt(d.save)} off the shop`].filter(Boolean).join(", ")}</small>
            </span>
            <button className="secondary small" disabled={busy} aria-label={`Cook double ${d.recipe.name}`} onClick={() => run(() => setMeals({ data: { meals: [
              { date: d.cook, slot: d.slot, recipeId: d.recipe.id }, { date: d.eat, slot: d.slot, recipeId: d.recipe.id, leftover: true },
            ] } }))}>Cook double</button>
          </li>
        ))}
      </ul>
      <ErrorLine error={error} />
    </section>
  );
}

export function LeftoversCard({ w }: Props) {
  const { run, busy, error } = useRun();
  const navigate = useNavigate();
  const all = useMemo(() => leftovers(w), [w]);
  const split = useMemo(() => whereItGoes(w), [w]);
  const fmt = fmtFor(w);
  const keep = all.filter((l) => l.keep !== "soon");
  const soon = all.filter((l) => l.keep === "soon");
  if (!all.length) return null;
  const line = (l: (typeof all)[number]) => (
    <li key={l.ing.id}><span>{l.ing.name}<small>{amount(l.qty, l.ing.unit)} left{l.keep === "freeze" && ". Freeze it to keep it"}</small></span><strong>{fmt(l.worth)}</strong></li>
  );
  return (
    <section className="card">
      <h2>{split.total ? `Where the ${fmt(split.total)} goes` : "What's left over"}</h2>
      {split.total > 0 && (
        <>
          <div className="meter tall" aria-hidden="true"><span style={{ width: `${(split.eaten / split.total) * 100}%` }} /></div>
          <div className="split"><span><strong>{fmt(split.eaten)}</strong> eaten this week</span><span><strong>{fmt(split.left)}</strong> left in the packs</span></div>
        </>
      )}
      {keep.length > 0 && (
        <>
          <h3>Can go towards next week</h3>
          <ul className="lines">{keep.slice(0, 5).map(line)}</ul>
          {keep.length > 5 && <details><summary>{keep.length - 5} more</summary><ul className="lines">{keep.slice(5).map(line)}</ul></details>}
        </>
      )}
      {soon.length > 0 && <p><strong>Use up soon:</strong> {list(soon.map((l) => `${amount(l.qty, l.ing.unit)}${l.ing.name.toLowerCase().includes(l.ing.unit) && l.ing.unit.length > 2 ? "" : ` ${l.ing.name.toLowerCase()}`}`))}. These won't last until next week once opened.</p>}
      {keep.length > 0 && (
        <>
          <div>
            <button disabled={busy} onClick={async () => { if (await run(() => planFromLeftovers({ data: { week: w.week } }))) await navigate({ to: "/meals", search: { week: addDays(w.week, 7) } }); }}>
              {busy ? "Planning…" : "Plan next week around these"}
            </button>
          </div>
          <p className="muted small">Next week's shop won't buy what you've already got, and its empty meals are filled with ones that use it. Meals you've already planned stay.</p>
        </>
      )}
      <ErrorLine error={error} />
    </section>
  );
}
