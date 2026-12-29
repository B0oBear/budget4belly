import { useRef, useState, type FormEvent } from "react";
import { ingredient, INGREDIENTS, productId, SLOTS, type Items, type Slot } from "../lib/food";
import { checkRecipe, knownId, LIMITS, parseCount, parseQty, parseWeight, UNIT_GROUPS, type OwnRecipe, type RecipeInput, type Unit } from "../lib/recipes";
import { CATEGORIES } from "../lib/categories";
import type { BasePrice } from "../lib/basePrice";
import type { WebRecipe } from "../lib/webRecipe";
import { saveRecipe } from "../server/planner";
import { ProductPicker } from "./ProductPicker";
import { ErrorLine, list, useRun } from "./ui";

type Row = { key: number; qty: string; unit: Unit; name: string; /** the exact product they chose, and its name */ product?: number; label?: string; /** the line on the website it was read from */ said?: string };

/** Adds a recipe, or changes `recipe`. A new one can start from a `draft` read from a website, or a `copy` of another recipe. */
export function RecipeForm({ recipe, draft, copy, categories, items, base, onDone, onCancel = onDone }: { recipe?: OwnRecipe; draft?: WebRecipe; copy?: RecipeInput; /** ones they've made up */ categories: string[]; items: Items; base: Record<string, BasePrice>; onDone: () => void; onCancel?: () => void }) {
  const { run, busy, error } = useRun();
  const [wrong, setWrong] = useState<string | null>(null);
  const next = useRef(1000);
  const saved = recipe ?? copy;
  const start = saved ?? draft;
  const [rows, setRows] = useState<Row[]>(() =>
    saved ? saved.ingredients.map((l, key) => ({ ...l, key, qty: String(+l.qty.toFixed(3)), label: l.product ? items[productId(l.product)]?.name : undefined }))
      : draft?.ingredients.length ? draft.ingredients.map((l, key) => ({ ...l, key, qty: l.qty === null ? "" : String(+l.qty.toFixed(3)) }))
      : [0, 1, 2].map((key) => ({ key, qty: "", unit: "g", name: "" })));
  const [steps, setSteps] = useState(() => (start?.steps.length ? start.steps : ["", ""]).map((text, key) => ({ key, text })));
  const setRow = (key: number, change: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const [picking, setPicking] = useState<number | null>(null);
  const picker = rows.find((r) => r.key === picking);
  const pickerId = picker && knownId(picker.name, items);
  /** A product only goes with the ingredient it was chosen for. */
  const rename = (r: Row, name: string) => setRow(r.key, knownId(name, items) === knownId(r.name, items) ? { name } : { name, product: undefined, label: undefined });
  const noAmount = draft ? rows.filter((r) => r.name.trim() && !r.qty.trim()).map((r) => r.name.trim()) : [];
  const unknown = rows.map((r) => r.name.trim()).filter((n) => n && !knownId(n, items));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    let checked: RecipeInput;
    try {
      checked = checkRecipe({
        name: f.get("name"), slot: f.get("slot"), category: f.get("category"), servings: parseCount(f.get("servings")), portion: parseWeight(f.get("portion")), mins: parseCount(f.get("mins")),
        // rows left empty are spare
        ingredients: rows.filter((r) => r.name.trim() || r.qty.trim()).map((r) => ({ qty: parseQty(r.qty), unit: r.unit, name: r.name, product: r.product })),
        steps: steps.map((s) => s.text).filter((s) => s.trim()),
      });
    } catch (err) {
      return setWrong(err instanceof Error ? err.message : String(err));
    }
    setWrong(null);
    if (await run(() => saveRecipe({ data: { id: recipe?.id ?? null, recipe: checked } }))) onDone();
  }

  return (
    <>
    <form className="stack" onSubmit={onSubmit}>
      {draft && (
        <div className="note" role="status">
          <p>We read this from {draft.site}. Check it against the website before you save, especially the amounts and meal type.</p>
          {noAmount.length > 0 && <p>There's no amount we can use for {list(noAmount)}. Add {noAmount.length === 1 ? "one, or remove it" : "them, or remove the ones you don't need"}.</p>}
        </div>
      )}
      <section className="card form">
        <label>Meal name<input name="name" required maxLength={LIMITS.name} defaultValue={start?.name} autoFocus /></label>
        <div className="fields">
          <label>Meal type
            <select name="slot" required defaultValue={start?.slot ?? "dinner"}>
              {SLOTS.map((s: Slot) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
            </select>
          </label>
          <label>Category (optional)
            <input name="category" list="categories" maxLength={LIMITS.category} defaultValue={saved?.category ?? ""} placeholder="Pick or type one" />
            <datalist id="categories">{[...new Set([...CATEGORIES, ...categories])].map((c) => <option key={c} value={c} />)}</datalist>
          </label>
          <label>Servings<input name="servings" required inputMode="numeric" defaultValue={start?.servings ?? ""} placeholder="4" /></label>
          <label>Portion weight (optional)<input name="portion" defaultValue={recipe?.portion ? `${recipe.portion}g` : ""} placeholder="350g or 12 oz" /></label>
          <label>Minutes (optional)<input name="mins" inputMode="numeric" defaultValue={start?.mins ?? ""} placeholder="30" /></label>
        </div>
      </section>

      <section className="card">
        <h2>Ingredients</h2>
        <p className="muted">Enter the amounts for the whole recipe, in metric or imperial. Each ingredient uses the cheapest one in the shops, unless you choose another.</p>
        <datalist id="known-ingredients">{[...Object.values(INGREDIENTS), ...Object.values(items).filter((i) => !i.of)].map((i) => <option key={i.id} value={i.name} />)}</datalist>
        <ul className="lines">
          {rows.map((r, i) => {
            const id = knownId(r.name, items);
            return (
            <li key={r.key} className="ingredient">
              <input className="name" value={r.name} onChange={(e) => rename(r, e.target.value)} maxLength={LIMITS.ingredient} list="known-ingredients" aria-label={`Ingredient ${i + 1}`} placeholder="Ingredient" />
              <input className="qty" value={r.qty} onChange={(e) => setRow(r.key, { qty: e.target.value })} aria-label={`Quantity of ingredient ${i + 1}`} placeholder="Amount" />
              <select value={r.unit} onChange={(e) => setRow(r.key, { unit: e.target.value as Unit })} aria-label={`Unit for ingredient ${i + 1}`}>
                {UNIT_GROUPS.map((g) => (
                  <optgroup key={g.label} label={g.label}>{g.units.map(([u, label]) => <option key={u} value={u}>{label}</option>)}</optgroup>
                ))}
              </select>
              <button type="button" className="link quiet" disabled={rows.length === 1} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} aria-label={`Remove ingredient ${i + 1}`}>Remove</button>
              {r.said && <p className="which"><span>Website: {r.said}</span></p>}
              {id && (
                <p className="which">
                  <span>{r.label ?? (r.product ? "The one you chose isn't sold any more, so this uses the cheapest" : base[id]?.product ? `Cheapest: ${base[id].product}` : "Cheapest")}</span>
                  <button type="button" className="link" onClick={() => setPicking(r.key)} aria-label={`Choose which ${ingredient(id, items).name.toLowerCase()} to use`}>Choose</button>
                </p>
              )}
            </li>
            );
          })}
        </ul>
        <div><button type="button" className="secondary small" disabled={rows.length >= LIMITS.ingredients} onClick={() => setRows([...rows, { key: next.current++, qty: "", unit: "g", name: "" }])}>Add an ingredient</button></div>
        {unknown.length > 0 && (
          <p className="note">We don't have a price or allergy details for {list(unknown)}. You can add {unknown.length === 1 ? "a price" : "prices"} once the recipe is saved.</p>
        )}
      </section>

      <section className="card">
        <h2>Steps</h2>
        <ol className="lines steps">
          {steps.map((s, i) => (
            <li key={s.key}>
              <textarea rows={2} value={s.text} maxLength={LIMITS.step} onChange={(e) => setSteps(steps.map((x) => (x.key === s.key ? { ...x, text: e.target.value } : x)))} aria-label={`Step ${i + 1}`} placeholder={`Step ${i + 1}`} />
              <button type="button" className="link quiet" disabled={steps.length === 1} onClick={() => setSteps(steps.filter((x) => x.key !== s.key))} aria-label={`Remove step ${i + 1}`}>Remove</button>
            </li>
          ))}
        </ol>
        <div><button type="button" className="secondary small" disabled={steps.length >= LIMITS.steps} onClick={() => setSteps([...steps, { key: next.current++, text: "" }])}>Add a step</button></div>
      </section>

      <ErrorLine error={wrong ?? error} />
      <div className="row">
        <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save recipe"}</button>
        <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
    {picker && pickerId && (
      <ProductPicker key={picker.key} ing={ingredient(pickerId, items)} chosen={!!picker.product} onClose={() => setPicking(null)}
        onPick={(p) => setRow(picker.key, { product: p?.id, label: p?.name })} />
    )}
    </>
  );
}
