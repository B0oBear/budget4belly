import { useState, type FormEvent } from "react";
import type { Item } from "../lib/food";
import { EXTRAS, ITEM_AISLES, ITEM_DIETS } from "../lib/items";
import { ALLERGIES } from "../lib/needs";
import { parseCount } from "../lib/recipes";
import { saveItem } from "../server/items";
import { ErrorLine, fromMinor, toMinor, useRun } from "./ui";

/** Adds an item to the shared list, or changes `item`. */
export function ItemForm({ item, price, onDone }: { item?: Item; price?: number; onDone: () => void }) {
  const { run, busy, error } = useRun();
  const [unit, setUnit] = useState<Item["unit"]>(item?.unit ?? "g");
  const per = unit === "items" ? "in one" : `per 100${unit}`;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const levels = Object.fromEntries([...ALLERGIES, ...EXTRAS].map(({ id }) => [id, f.get(`level-${id}`)]));
    const ok = await run(async () => saveItem({
      data: {
        id: item?.id ?? null, price: String(f.get("price") ?? "").trim() ? toMinor(f.get("price")) : null, checked: f.get("checked") === "on",
        item: {
          name: f.get("name"), pack: parseCount(f.get("pack")), unit, each: parseCount(f.get("each")), aisle: f.get("aisle"), diet: f.get("diet"), levels,
          kcal: parseCount(f.get("kcal")), protein: parseCount(f.get("protein")), veg: f.get("veg") === "on" ? "v" : "",
        },
      },
    }));
    if (ok) onDone();
  }
  const level = (id: string, label: string, unsure: boolean, hint?: string) => (
    <label key={id}>
      {label}
      <select name={`level-${id}`} required={!unsure} defaultValue={item?.levels[id] ?? ""}>
        <option value="">{unsure ? "Not sure" : "Choose…"}</option>
        <option value="no">No</option>
        <option value="maybe">May contain</option>
        <option value="yes">Contains</option>
      </select>
      {hint && <small>{hint}</small>}
    </label>
  );

  return (
    <form className="stack" onSubmit={onSubmit}>
      <section className="card form">
        <label>Name<input name="name" required maxLength={60} defaultValue={item?.name} autoFocus placeholder="Beef mince" />
          <small>Recipes match this name exactly, so use what people would type. Supermarket products with all these words in their name count as it.</small>
        </label>
        <div className="fields">
          <label>Pack size<input name="pack" required inputMode="numeric" defaultValue={item?.pack} placeholder="500" /></label>
          <label>Measured in
            <select value={unit} onChange={(e) => setUnit(e.target.value as Item["unit"])}>
              <option value="g">Grams</option><option value="ml">Millilitres</option><option value="items">Number of items</option>
            </select>
          </label>
          {unit === "items" && <label>Weight of one, in grams<input name="each" required inputMode="numeric" defaultValue={item?.each ?? ""} placeholder="60" /></label>}
          <label>Price of a pack (£, optional)<input name="price" inputMode="decimal" defaultValue={price === undefined ? "" : fromMinor(price)} placeholder="Cheapest we find" /></label>
          <label>Aisle
            <select name="aisle" required defaultValue={item?.aisle ?? ""}>
              <option value="">Choose…</option>
              {ITEM_AISLES.map((a) => <option key={a}>{a}</option>)}
            </select>
          </label>
        </div>
      </section>
      <section className="card form">
        <h2>Who can eat it</h2>
        <p className="muted">The app uses this to keep food away from people who can't have it. Copy it from the label, including "may contain" warnings.</p>
        <label>Diet
          <select name="diet" required defaultValue={item?.diet ?? ""}>
            <option value="">Choose…</option>
            {ITEM_DIETS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <h3>Allergens</h3>
        <div className="fields levels">{ALLERGIES.map((a) => level(a.id, a.label, false, a.hint))}</div>
        <details>
          <summary>Other intolerances (optional)</summary>
          <p className="muted">Leave these as "Not sure" if you don't know. People who avoid them will be told to check the label.</p>
          <div className="fields levels">{EXTRAS.map((a) => level(a.id, a.label, true))}</div>
        </details>
      </section>
      <section className="card form">
        <h2>Nutrition (optional)</h2>
        <div className="fields">
          <label>Calories (kcal) {per}<input name="kcal" inputMode="decimal" defaultValue={item?.hasNutrition ? item.kcal : ""} /></label>
          <label>Protein (g) {per}<input name="protein" inputMode="decimal" defaultValue={item?.hasNutrition ? item.protein : ""} /></label>
        </div>
        <div className="choices"><label className="choice wide"><input type="checkbox" name="veg" defaultChecked={item?.veg === "v"} /><span>Counts towards 5 a day</span></label></div>
      </section>
      <div className="choices"><label className="choice wide"><input type="checkbox" name="checked" required /><span>I've checked the diet and allergens against the label</span></label></div>
      <ErrorLine error={error} />
      <div className="row">
        <button type="submit" disabled={busy}>{busy ? "Saving…" : item ? "Save changes" : "Add item"}</button>
        <button type="button" className="secondary" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}
