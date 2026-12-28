import { useState, type ReactNode } from "react";
import { ingredient, money, type Currency, type Items, type Rating, type Recipe, type Slot, SLOTS } from "../lib/food";

/** `cost` is for one person, or null when some of it has no price. */
export type MealRow = { x: Recipe; cost: number | null; rating?: Rating };

const HEADINGS: Record<Slot, string> = { breakfast: "Breakfasts", lunch: "Lunches", dinner: "Dinners", snack: "Snacks" };
const QUICK_MINS = 15;
const CHEAP = 100;
/** How many show at first, and with each press of "Show more". */
const PAGE = 15;

function Chips<K extends string>({ label, options, on, toggle }: { label: string; options: [K, string][]; on: (k: K) => boolean; toggle: (k: K) => void }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map(([k, text]) => <button key={k} type="button" aria-pressed={on(k)} onClick={() => toggle(k)}>{text}</button>)}
    </div>
  );
}

/** A long list of meals with a search box and filters, a page at a time. `bySlot` adds a choice of breakfasts, lunches and so on. */
export function MealSearch({ rows, items, currency, bySlot = false, children }: {
  rows: MealRow[]; items: Items; currency: Currency; bySlot?: boolean; children: (rows: MealRow[]) => ReactNode;
}) {
  const [text, setText] = useState("");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [filters, setFilters] = useState<string[]>([]);
  const [shown, setShown] = useState(PAGE);
  const change = (f: () => void) => { f(); setShown(PAGE); };
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const TESTS: Record<string, (r: MealRow) => boolean> = {
    quick: (r) => !!r.x.mins && r.x.mins <= QUICK_MINS,
    cheap: (r) => r.cost !== null && r.cost < CHEAP,
    liked: (r) => r.rating === "love" || r.rating === "like",
    mine: (r) => !!r.x.own,
  };
  const found = rows.filter((r) => {
    if ((slot && r.x.slot !== slot) || !filters.every((f) => TESTS[f](r))) return false;
    if (!words.length) return true;
    const about = [r.x.name, ...(r.x.lines?.map((l) => l.name) ?? Object.keys(r.x.uses).map((id) => ingredient(id, items).name))].join(" ").toLowerCase();
    return words.every((w) => about.includes(w));
  });
  return (
    <>
      <input type="search" aria-label="Search meals" placeholder={`Search ${rows.length} meals or an ingredient`} value={text} onChange={(e) => change(() => setText(e.target.value))} />
      {bySlot && <Chips label="Kind of meal" options={SLOTS.map((s) => [s, HEADINGS[s]])} on={(s) => slot === s} toggle={(s) => change(() => setSlot(slot === s ? null : s))} />}
      <Chips
        label="Filters" options={[["quick", `Up to ${QUICK_MINS} min`], ["cheap", `Under ${money(CHEAP, currency).replace(/\.00$/, "")}`], ["liked", "Ones I like"], ["mine", "My recipes"]]}
        on={(f) => filters.includes(f)} toggle={(f) => change(() => setFilters(filters.includes(f) ? filters.filter((x) => x !== f) : [...filters, f]))}
      />
      <p className="muted small" role="status">{found.length === 0 ? "No meals match. Try fewer filters or another word." : `${found.length} ${found.length === 1 ? "meal" : "meals"}`}</p>
      {children(found.slice(0, shown))}
      {found.length > shown && <button type="button" className="secondary" onClick={() => setShown(shown + PAGE)}>Show more ({found.length - shown} left)</button>}
    </>
  );
}
