import { useEffect, useRef, useState } from "react";
import type { Ingredient, Item } from "../lib/food";
import type { Choice } from "../lib/shops";
import { getChoices } from "../server/basePrices";
import { ProductList } from "./ProductList";
import { ErrorLine } from "./ui";

/** Picks the exact product a recipe uses, like organic onions, instead of whichever is cheapest. */
export function ProductPicker({ ing, chosen, onPick, onClose }: { ing: Ingredient | Item; chosen: boolean; onPick: (p: Choice | null) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [products, setProducts] = useState<Choice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [words, setWords] = useState("");
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    getChoices({ data: { item: ing.id } }).then((all) => setProducts(all.filter((p) => p.pack !== null)), (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [ing.id]);
  const pick = (p: Choice | null) => {
    onPick(p);
    ref.current?.close();
  };
  const want = words.toLowerCase().split(/\s+/).filter(Boolean);
  const found = products?.filter((p) => want.every((w) => p.name.toLowerCase().includes(w)));
  return (
    <dialog ref={ref} className="lookup" onClose={onClose} aria-labelledby="picker-title">
      <div className="split">
        <h2 id="picker-title">Which {ing.name.toLowerCase()}?</h2>
        <button className="link" onClick={() => ref.current?.close()}>Close</button>
      </div>
      <ErrorLine error={error} />
      {!products && !error && <p role="status">Looking…</p>}
      {products?.length === 0 && <p>We don't have any supermarket products for this yet, so it uses our estimate.</p>}
      {products && found && products.length > 0 && (
        <>
          <p className="muted small">Cheapest first. Prices are from the last time each shop was checked. Allergy details are for {ing.name.toLowerCase()} in general, so check the label of the one you buy.</p>
          {chosen && <button className="secondary" onClick={() => pick(null)}>Use whichever is cheapest</button>}
          <input value={words} onChange={(e) => setWords(e.target.value)} maxLength={100} aria-label="Words in the product's name" placeholder="Organic, brown, Tesco Finest…" />
          {found.length === 0 ? <p>None of them have all those words in their name.</p> : <ProductList key={words} products={found} ing={ing} busy={false} onChoose={pick} />}
        </>
      )}
    </dialog>
  );
}
