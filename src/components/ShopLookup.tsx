import { useEffect, useRef, useState } from "react";
import { dayText } from "../lib/basePrice";
import { amount, type Ingredient, type Item } from "../lib/food";
import { inOurUnit, ourSizes, priceFor, shopName, type Choice } from "../lib/shops";
import { getChoices, searchProducts, setProductItem } from "../server/basePrices";
import { gbp, ProductList } from "./ProductList";
import { ErrorLine, useRun } from "./ui";

/** The supermarket products that count as an item. The owner can take wrong ones out, and add others. */
export function ShopLookup({ ing, onClose }: { ing: Ingredient | Item; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { run, busy, error } = useRun();
  const [words, setWords] = useState("");
  /** What was searched for, or "" for the products that count now. */
  const [list, setList] = useState<{ q: string; products: Choice[]; n: number } | null>(null);
  const [chosen, setChosen] = useState<Choice | null>(null);
  const load = async (q: string) => {
    const products = await (q ? searchProducts({ data: { item: ing.id, q } }) : getChoices({ data: { item: ing.id } }));
    setList((old) => ({ q, products, n: (old?.n ?? 0) + 1 }));
  };
  useEffect(() => {
    if (ref.current?.open) return;
    ref.current?.showModal();
    void run(() => load(""));
  }, []);
  const count = (p: Choice, pack: number | null) => run(async () => {
    await setProductItem({ data: { id: p.id, item: pack === null ? null : ing.id, pack } });
    setWords("");
    await load("");
    setChosen(null);
  });
  const name = ing.name.toLowerCase();
  return (
    <dialog ref={ref} className="lookup" onClose={onClose} aria-labelledby="lookup-title">
      <div className="split">
        <h2 id="lookup-title">{ing.name}, {amount(ing.pack, ing.unit)}</h2>
        <button className="link" onClick={() => ref.current?.close()}>Close</button>
      </div>
      {chosen ? <Product key={chosen.id} p={chosen} ing={ing} busy={busy} error={error} onCount={(pack) => void count(chosen, pack)} onBack={() => setChosen(null)} /> : (
        <>
          <form className="row" onSubmit={(e) => { e.preventDefault(); void run(() => load(words.trim())); }}>
            <input value={words} onChange={(e) => setWords(e.target.value)} maxLength={100} required aria-label="Words in the product's name" placeholder="Find another product" />
            <button disabled={busy}>Search</button>
          </form>
          <ErrorLine error={error} />
          {!list ? busy && <p role="status">Looking…</p> : (
            <>
              <p className="muted small">
                {list.q ? <>Products with "{list.q}" in their name. Choose one to count it as {name}. <button className="link" disabled={busy} onClick={() => { setWords(""); void run(() => load("")); }}>Back to {name}</button></>
                  : list.products.length ? `These count as ${name}. The cheapest sets the price, unless it's a bulk pack. Choose one to fix its size or take it out.` : `No products count as ${name} yet. Search for some to add.`}
              </p>
              {list.q && !list.products.length && <p>Nothing has all of those words in its name. Try fewer.</p>}
              <ProductList key={list.n} products={list.products} ing={ing} busy={busy} onChoose={setChosen} />
            </>
          )}
        </>
      )}
    </dialog>
  );
}

function Product({ p, ing, busy, error, onCount, onBack }: {
  p: Choice; ing: Ingredient | Item; busy: boolean; error: string | null; /** how much of the item is in it, or null when it isn't one */ onCount: (pack: number | null) => void; onBack: () => void;
}) {
  const ours = ourSizes(ing);
  const [qty, setQty] = useState(p.pack ? String(+p.pack.toFixed(1)) : "");
  const [unit, setUnit] = useState(ing.unit);
  const units = [...new Set([ing.unit, ...ours.map((s) => s.unit)])];
  // the amount as we count it is already drained, so only convert one typed in another unit
  const pack = Number(qty) > 0 ? (unit === ing.unit ? Number(qty) : inOurUnit({ qty: Number(qty), unit }, ing)) : null;
  const counts = p.item === ing.id;
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (pack) onCount(pack); }}>
      <div>
        <strong>{p.name}</strong>
        <p className="muted">
          {shopName(p.store)}, {gbp(p.price)} on {dayText(p.seen)}.
          {p.was !== null && p.was > p.price && ` Was ${gbp(p.was)}, so this may not last.`}
          {p.member !== null && p.member < p.price && ` ${gbp(p.member)} with a loyalty card.`}
          {p.url && <> <a href={p.url} target="_blank" rel="noreferrer">See it at {shopName(p.store)}</a></>}
        </p>
        {p.offer && <p className="muted small">Offer: {p.offer}</p>}
        {p.item && !counts && <p className="note">This counts as something else now. It can only count as one item.</p>}
      </div>
      <label>
        How much is in it?
        <span className="row">
          <input value={qty} onChange={(e) => setQty(e.target.value)} type="number" min="0.1" step="any" required className="short" />
          {units.length > 1 ? <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Unit">{units.map((u) => <option key={u}>{u}</option>)}</select> : unit}
        </span>
        <small>{!p.pack ? "Its name doesn't say, so check the pack. " : p.rough ? "This is our best guess, so check it. " : ""}Leave out any liquid that gets drained.</small>
      </label>
      {pack && <p>That's <strong>{gbp(priceFor(p.price, pack, ing))}</strong> for {amount(ing.pack, ing.unit)}.</p>}
      <ErrorLine error={error} />
      <div className="row">
        <button disabled={busy || !pack}>{counts ? "Save the size" : `Count it as ${ing.name.toLowerCase()}`}</button>
        {counts && <button type="button" className="secondary" disabled={busy} onClick={() => onCount(null)}>Take it out</button>}
        <button type="button" className="secondary" disabled={busy} onClick={onBack}>Back</button>
      </div>
    </form>
  );
}
