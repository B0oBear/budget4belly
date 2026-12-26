import { useEffect, useRef, useState } from "react";
import { dayText } from "../lib/averages";
import { amount, money, type Ingredient, type Item } from "../lib/food";
import { lastWord, matches, ourSizes, packPriceFrom, shopName, shopWords, type Match } from "../lib/shops";
import { findInShops, saveBasePrices } from "../server/basePrices";
import { ErrorLine, useRun } from "./ui";

const gbp = (n: number) => money(n, "GBP");
const FIRST = 20;

/** Finds an ingredient in the supermarkets, so the owner can use one's price for everyone. */
export function ShopLookup({ ing, now, onClose }: { ing: Ingredient | Item; /** the price in use */ now: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { run, busy, error } = useRun();
  const [words, setWords] = useState(() => shopWords(ing.name));
  const [found, setFound] = useState<{ matches: Match[]; total: number } | null>(null);
  const [store, setStore] = useState("");
  const [all, setAll] = useState(false);
  const [chosen, setChosen] = useState<Match | null>(null);

  /** Looks for each of these in turn until something is found. */
  const search = (...tries: string[]) => run(async () => {
    for (const q of tries) {
      const { products, total } = await findInShops({ data: { q } });
      setWords(q);
      setFound({ matches: matches(products, ing), total });
      if (products.length) break;
    }
    setStore("");
    setAll(false);
  });
  useEffect(() => {
    if (ref.current?.open) return;
    ref.current?.showModal();
    void search(words, lastWord(words));
  }, []);

  const stores = [...new Set(found?.matches.map((m) => m.product.store))].sort();
  const here = found?.matches.filter((m) => !store || m.product.store === store) ?? [];
  const shown = all ? here : here.slice(0, FIRST);
  return (
    <dialog ref={ref} className="lookup" onClose={onClose} aria-labelledby="lookup-title">
      <div className="split">
        <p className="muted">Look up a price</p>
        <button className="link" onClick={() => ref.current?.close()}>Close</button>
      </div>
      <h2 id="lookup-title">{ing.name}, {amount(ing.pack, ing.unit)}</h2>
      <p className="muted">{gbp(now)} now.</p>
      {chosen ? (
        <UseProduct key={chosen.product.id} match={chosen} ing={ing} now={now} busy={busy} error={error} onBack={() => setChosen(null)}
          onUse={async (price) => {
            const { store, seen } = chosen.product;
            if (await run(() => saveBasePrices({ data: [{ item: ing.id, price, source: "shop", shop: store, pricedOn: seen }] }))) ref.current?.close();
          }} />
      ) : (
        <>
          <form className="row" onSubmit={(e) => { e.preventDefault(); void search(words); }}>
            <input value={words} onChange={(e) => setWords(e.target.value)} maxLength={100} required aria-label="Words in the product's name" />
            <button disabled={busy}>{busy ? "Searching…" : "Search"}</button>
          </form>
          <ErrorLine error={error} />
          {found && (found.matches.length === 0 ? <p>Nothing has all of those words in its name. Try fewer.</p> : (
            <>
              <p className="muted small">
                Prices are for {amount(ing.pack, ing.unit)}, cheapest first. They're from the last time each shop was checked, so they may have changed.
                {found.total > found.matches.length && ` These are ${found.matches.length} of the ${found.total} products found. Add a word to narrow it down.`}
              </p>
              {stores.length > 1 && (
                <label className="row">
                  Shop
                  <select value={store} onChange={(e) => { setStore(e.target.value); setAll(false); }}>
                    <option value="">All ({found.matches.length})</option>
                    {stores.map((s) => <option key={s} value={s}>{shopName(s)} ({found.matches.filter((m) => m.product.store === s).length})</option>)}
                  </select>
                </label>
              )}
              <ul className="picks">
                {shown.map((m) => (
                  <li key={m.product.id}>
                    <button className="pick" disabled={busy} onClick={() => setChosen(m)}>
                      <span>{m.product.name}<small>{shopName(m.product.store)}, {gbp(m.product.price)} on {dayText(m.product.seen)}{m.product.was !== null && m.product.was > m.product.price && `. Was ${gbp(m.product.was)}`}</small></span>
                      <span>{m.price === null ? "Size not known" : `${m.size?.rough ? "About " : ""}${gbp(m.price)}`}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {here.length > shown.length && <button className="secondary" onClick={() => setAll(true)}>Show {here.length - shown.length} more</button>}
            </>
          ))}
        </>
      )}
    </dialog>
  );
}

/** The product picked: check how much is in it, then use its price. */
function UseProduct({ match: { product: p, size }, ing, now, busy, error, onUse, onBack }: {
  match: Match; ing: Ingredient | Item; now: number; busy: boolean; error: string | null; onUse: (price: number) => void; onBack: () => void;
}) {
  const ours = ourSizes(ing);
  const [qty, setQty] = useState(size ? String(size.qty) : "");
  const [unit, setUnit] = useState(size?.unit ?? ours[0].unit);
  const price = packPriceFrom(p.price, { qty: Number(qty), unit }, ing);
  const label = ours.find((s) => s.unit === unit)!;
  const big = price !== null && Math.abs(price - now) > now / 2;
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (price !== null) onUse(price); }}>
      <div>
        <strong>{p.name}</strong>
        <p className="muted">
          {shopName(p.store)}, {gbp(p.price)} on {dayText(p.seen)}{p.unitPrice && `, ${p.unitPrice.replace(/^\((.*)\)$/, "$1")}`}.
          {p.was !== null && p.was > p.price && ` Was ${gbp(p.was)}, so this may not last.`}
          {p.member !== null && p.member < p.price && ` ${gbp(p.member)} with a loyalty card.`}
          {p.url && <> <a href={p.url} target="_blank" rel="noreferrer">See it at {shopName(p.store)}</a></>}
        </p>
        {p.offer && <p className="muted small">Offer: {p.offer}</p>}
      </div>
      <label>
        How much is in it?
        <span className="row">
          <input value={qty} onChange={(e) => setQty(e.target.value)} type="number" min="0.1" step="any" required className="short" />
          {ours.length > 1
            ? <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Unit">{ours.map((s) => <option key={s.unit}>{s.unit}</option>)}</select>
            : unit}
        </span>
        <small>
          {!size ? "Its name doesn't say, so check the pack. " : size.rough ? "Worked out from the unit price, so check it. " : ""}
          Ours is {amount(label.qty, label.unit)}{label.unit === ing.unit && label.qty !== ing.pack && " before draining"}.
        </small>
      </label>
      {price !== null && <p>{ing.name}: {gbp(now)} → <strong>{gbp(price)}</strong></p>}
      {big && <p className="note">That's a big change. Check it's the same food and the right size, and not a short offer.</p>}
      <ErrorLine error={error} />
      <div className="row">
        <button disabled={busy || price === null}>{price === null ? "Use this price" : `Use ${gbp(price)}`}</button>
        <button type="button" className="secondary" disabled={busy} onClick={onBack}>Back</button>
      </div>
    </form>
  );
}
