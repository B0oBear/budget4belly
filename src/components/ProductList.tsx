import { useState } from "react";
import { dayText } from "../lib/basePrice";
import { amount, money, type Ingredient, type Item } from "../lib/food";
import { shopName, type Choice } from "../lib/shops";

export const gbp = (n: number) => money(n, "GBP");
const FIRST = 20;

/** Supermarket products to choose from: what each costs on the shelf, and for one of our packs so they compare. Show it with a new `key` for a new list. */
export function ProductList({ products, ing, busy, onChoose }: { products: Choice[]; ing: Ingredient | Item; busy: boolean; onChoose: (p: Choice) => void }) {
  const [store, setStore] = useState("");
  const [all, setAll] = useState(false);
  const stores = [...new Set(products.map((p) => p.store))].sort();
  const here = products.filter((p) => !store || p.store === store);
  const shown = all ? here : here.slice(0, FIRST);
  return (
    <>
      {stores.length > 1 && (
        <label className="row">
          Shop
          <select value={store} onChange={(e) => { setStore(e.target.value); setAll(false); }}>
            <option value="">All ({products.length})</option>
            {stores.map((s) => <option key={s} value={s}>{shopName(s)} ({products.filter((p) => p.store === s).length})</option>)}
          </select>
        </label>
      )}
      <ul className="picks">
        {shown.map((p) => (
          <li key={p.id}>
            <button type="button" className="pick" disabled={busy} onClick={() => onChoose(p)}>
              <span>
                {p.name}
                <small>{shopName(p.store)}, {gbp(p.price)}{p.pack && ` for ${p.rough ? "about " : ""}${amount(p.pack, ing.unit)}`} on {dayText(p.seen)}{p.was !== null && p.was > p.price && `. Was ${gbp(p.was)}`}</small>
              </span>
              <span>{p.each === null ? "Size not known" : <>{gbp(p.each)}<small>per {amount(ing.pack, ing.unit)}</small></>}</span>
            </button>
          </li>
        ))}
      </ul>
      {here.length > shown.length && <button type="button" className="secondary" onClick={() => setAll(true)}>Show {here.length - shown.length} more</button>}
    </>
  );
}
