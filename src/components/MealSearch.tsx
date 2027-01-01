import { useState, type ReactNode } from "react";
import { categoryOf, sortCategories } from "../lib/categories";
import { ingredient, money, type Currency, type Items, type Rating, type Recipe, type Slot, SLOTS } from "../lib/food";

/** `cost` is for one person, or null when some of it has no price. */
export type MealRow = { x: Recipe; cost: number | null; rating?: Rating; tags?: string[]; /** how many ingredients they'd have to buy, if they've listed their kitchen */ missing?: number };

const HEADINGS: Record<Slot, string> = { breakfast: "Breakfasts", lunch: "Lunches", dinner: "Dinners", snack: "Snacks" };
const QUICK_MINS = 15;
const CHEAP = 100;
/** How many show at first, and with each press of "Show more". */
const PAGE = 24;
/** How many of each category show before one is chosen. */
const TASTER = 4;

const SORTS = { name: "A to Z", quick: "Quickest first", cheap: "Cheapest first" };
type Sort = keyof typeof SORTS;
/** Ones we don't know the time or cost of go last. */
const by = (n: (r: MealRow) => number | null | undefined) => (a: MealRow, b: MealRow) => (n(a) ?? Infinity) === (n(b) ?? Infinity) ? 0 : (n(a) ?? Infinity) - (n(b) ?? Infinity);
const ORDER: Record<Sort, (a: MealRow, b: MealRow) => number> = {
  name: (a, b) => a.x.name.localeCompare(b.x.name, "en"), quick: by((r) => r.x.mins), cheap: by((r) => r.cost),
};

function Chips<K extends string>({ label, options, on, toggle }: { label: string; options: [K, string][]; on: (k: K) => boolean; toggle: (k: K) => void }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map(([k, text]) => <button key={k} type="button" aria-pressed={on(k)} onClick={() => toggle(k)}>{text}</button>)}
    </div>
  );
}

/**
 * Meals with a search box and filters, a page at a time. `browse` is for all of them: it adds a choice of breakfasts, lunches and so on, and
 * an order, and shows a few from each category until they search or choose one. Without it they stay in the order given.
 */
export function MealSearch({ rows, items, currency, browse = false, children }: {
  rows: MealRow[]; items: Items; currency: Currency; browse?: boolean; children: (rows: MealRow[]) => ReactNode;
}) {
  const [text, setText] = useState("");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("name");
  const [filters, setFilters] = useState<string[]>([]);
  const [shown, setShown] = useState(PAGE);
  const change = (f: () => void) => { f(); setShown(PAGE); };
  const kitchen: [string, string][] = rows.some((r) => r.missing !== undefined) ? [["home", "In my kitchen"], ["nearly", "2 or fewer to buy"]] : [];
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const TESTS: Record<string, (r: MealRow) => boolean> = {
    quick: (r) => !!r.x.mins && r.x.mins <= QUICK_MINS,
    cheap: (r) => r.cost !== null && r.cost < CHEAP,
    liked: (r) => r.rating === "love" || r.rating === "like",
    mine: (r) => !!r.x.own,
    home: (r) => r.missing === 0,
    nearly: (r) => r.missing !== undefined && r.missing <= 2,
  };
  const matching = rows.filter((r) => {
    if ((slot && r.x.slot !== slot) || (tag && !r.tags?.includes(tag)) || !filters.every((f) => TESTS[f](r))) return false;
    if (!words.length) return true;
    const about = [r.x.name, categoryOf(r.x), ...(r.tags ?? []), ...(r.x.lines?.map((l) => l.name) ?? Object.keys(r.x.uses).map((id) => ingredient(id, items).name))].join(" ").toLowerCase();
    return words.every((w) => about.includes(w));
  });
  const tags = [...new Set([...rows.flatMap((r) => r.tags ?? []), ...(tag ? [tag] : [])])].sort((a, b) => a.localeCompare(b, "en"));
  const groups = new Map<string, MealRow[]>();
  for (const r of matching) groups.set(categoryOf(r.x), [...(groups.get(categoryOf(r.x)) ?? []), r]);
  // the chosen one stays in the list when nothing in it matches, so it can be seen and changed
  const categories = sortCategories([...groups.keys(), ...(category ? [category] : [])]);
  const found = category ? groups.get(category) ?? [] : matching;
  if (browse) found.sort(ORDER[sort]);
  const grouped = browse && !category && !tag && !words.length && sort === "name";
  return (
    <>
      <input type="search" aria-label="Search meals" placeholder={`Search ${rows.length} meals, ingredients or tags`} value={text} onChange={(e) => change(() => setText(e.target.value))} />
      {browse && <Chips label="Kind of meal" options={SLOTS.map((s) => [s, HEADINGS[s]])} on={(s) => slot === s} toggle={(s) => change(() => setSlot(slot === s ? null : s))} />}
      <Chips
        label="Filters" options={[["quick", `Up to ${QUICK_MINS} min`], ["cheap", `Under ${money(CHEAP, currency).replace(/\.00$/, "")}`], ["liked", "Ones I like"], ["mine", "My recipes"], ...kitchen]}
        on={(f) => filters.includes(f)} toggle={(f) => change(() => setFilters(filters.includes(f) ? filters.filter((x) => x !== f) : [...filters, f]))}
      />
      <div className="meal-selects">
        <label>Category
          <select value={category ?? ""} onChange={(e) => change(() => setCategory(e.target.value || null))}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c} ({groups.get(c)?.length ?? 0})</option>)}
          </select>
        </label>
        {tags.length > 0 && (
          <label>Tag
            <select value={tag ?? ""} onChange={(e) => change(() => setTag(e.target.value || null))}>
              <option value="">Any tag</option>
              {tags.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        )}
        {browse && (
          <label>Order
            <select value={sort} onChange={(e) => change(() => setSort(e.target.value as Sort))}>
              {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="muted small" role="status">{found.length === 0 ? "No meals match. Try fewer filters or another word." : `${found.length} ${found.length === 1 ? "meal" : "meals"}`}</p>
      {grouped ? categories.map((c) => {
        const all = groups.get(c)!.sort(ORDER.name);
        return (
          <section key={c} className="meal-group">
            <div className="split">
              <h2>{c}</h2>
              {all.length > TASTER && <button type="button" className="link" aria-label={`See all ${all.length} in ${c}`} onClick={() => { change(() => setCategory(c)); window.scrollTo(0, 0); }}>See all {all.length}</button>}
            </div>
            {children(all.slice(0, TASTER))}
          </section>
        );
      }) : (
        <>
          {browse && category && (
            <div className="split">
              <h2>{category}</h2>
              <button type="button" className="link" onClick={() => change(() => setCategory(null))}>All categories</button>
            </div>
          )}
          {children(found.slice(0, shown))}
          {found.length > shown && <button type="button" className="secondary" onClick={() => setShown(shown + PAGE)}>Show more ({found.length - shown} left)</button>}
        </>
      )}
    </>
  );
}
