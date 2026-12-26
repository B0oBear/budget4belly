import { createFileRoute, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { ItemForm } from "../../components/ItemForm";
import { PriceCredit } from "../../components/PriceCredit";
import { ShopLookup } from "../../components/ShopLookup";
import { gbp } from "../../components/ProductList";
import { ErrorLine, fromMinor, toMinor, useRun } from "../../components/ui";
import { dayText, priceNote } from "../../lib/basePrice";
import { AISLES, amount, INGREDIENTS, type Item } from "../../lib/food";
import { knownId } from "../../lib/recipes";
import { getBasePrices, getCatalogue, loadPrices, setBasePrice } from "../../server/basePrices";
import { deleteItem, getItems } from "../../server/items";

export const Route = createFileRoute("/_authed/prices")({
  beforeLoad: ({ context }) => {
    if (!context.user.owner) throw notFound();
  },
  loader: async () => {
    const [base, items, shops] = await Promise.all([getBasePrices(), getItems(), getCatalogue()]);
    return { base, items, shops };
  },
  head: () => ({ meta: [{ title: "Prices | Budget for Your Belly" }] }),
  component: Prices,
});

function Prices() {
  const { base, items, shops } = Route.useLoaderData();
  const { run, busy, error } = useRun();
  const [loaded, setLoaded] = useState<{ products: number; matched: number } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<"add" | Item | null>(null);
  const [lookup, setLookup] = useState<string | null>(null);
  const now = (id: string) => base[id]?.price ?? INGREDIENTS[id].price;
  const show = (f: typeof form) => {
    setForm(f);
    window.scrollTo(0, 0);
  };
  const typed = (id: string) => base[id]?.source === "manual";
  const all = [...Object.values(INGREDIENTS), ...Object.values(items)];
  const guesses = all.filter((i) => !base[i.id]).length;

  if (form) {
    const item = form === "add" ? undefined : form;
    return (
      <main className="page medium">
        <h1>{item ? `Change ${item.name}` : "Add an item"}</h1>
        {!item && <p>Everyone can use it in their own recipes, with the price filled in.</p>}
        <ItemForm item={item} price={item && typed(item.id) ? now(item.id) : undefined} onDone={() => show(null)} />
      </main>
    );
  }

  return (
    <main className="page medium">
      <div className="split">
        <h1>Prices</h1>
        <button onClick={() => show("add")}>Add an item</button>
      </div>
      <p>Each item uses its cheapest supermarket product, unless you type a price here. Everyone's plans and shopping lists use these, unless they've typed their own. Only you can see this page.</p>
      <ErrorLine error={error} />
      <section className="card">
        <h2>Supermarket prices</h2>
        <p>
          {shops.total && shops.seen ? `${shops.total.toLocaleString("en-GB")} products, last checked in the shops on ${dayText(shops.seen)}.` : "No products yet, so prices are estimates."}
          {shops.total > 0 && guesses > 0 && ` ${guesses} of the ${all.length} items have no product with a size we can read, so they use an estimate.`}
        </p>
        <p><button disabled={busy} onClick={() => run(async () => { setLoaded(null); setLoaded(await loadPrices()); })}>{busy ? "Working…" : "Get the latest prices"}</button></p>
        {loaded && <p role="status">Done. {loaded.products.toLocaleString("en-GB")} products are in, and {loaded.matched.toLocaleString("en-GB")} of them count as one of these items.</p>}
      </section>
      {AISLES.map((aisle) => {
        const here = all.filter((i) => i.aisle === aisle);
        return here.length > 0 && (
          <section key={aisle}>
            <h2>{aisle}</h2>
            <ul className="lines">
              {here.map(({ id, name, pack, unit }) => (
                <li key={id}>
                  <span>{name}<small>{amount(pack, unit)}, {typed(id) ? `your price, ${priceNote(base[id])}` : priceNote(base[id])}{items[id] && ". Added by you"}</small>
                    {base[id]?.product && <small>{base[id].product}</small>}
                    {items[id] && knownId(name, {}) && <small className="error">This is built in now, so recipes use that one. You can remove yours.</small>}
                  </span>
                  {editing === id ? (
                    <form
                      className="row price"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const v = String(new FormData(e.currentTarget).get("price") ?? "").trim();
                        const ok = await run(async () => setBasePrice({ data: { item: id, price: v ? toMinor(v) : null } }));
                        if (ok) setEditing(null);
                      }}
                    >
                      <input name="price" inputMode="decimal" autoFocus defaultValue={typed(id) ? fromMinor(now(id)) : ""} placeholder={fromMinor(now(id))} aria-label={`Price of one pack of ${name}. Leave empty to use the cheapest product.`} />
                      <button className="small" disabled={busy}>Save</button>
                    </form>
                  ) : (
                    <button className="link" onClick={() => setEditing(id)} aria-label={`${name} ${gbp(now(id))}. Change the price`}>{gbp(now(id))}</button>
                  )}
                  {editing !== id && <button className="link quiet" onClick={() => setLookup(id)} aria-label={`Products that count as ${name}`}>{shops.counts[id] ?? 0} {shops.counts[id] === 1 ? "product" : "products"}</button>}
                  {items[id] && editing !== id && (
                    <>
                      <button className="link quiet" onClick={() => show(items[id])} aria-label={`Change ${name}`}>Change</button>
                      <button className="link quiet" disabled={busy} aria-label={`Remove ${name}`}
                        onClick={() => confirm(`Remove ${name}? Recipes that use it will lose its price and allergy details.`) && run(() => deleteItem({ data: { id } }))}>Remove</button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <PriceCredit base={base} />
      {lookup && (INGREDIENTS[lookup] ?? items[lookup]) && <ShopLookup key={lookup} ing={INGREDIENTS[lookup] ?? items[lookup]} onClose={() => setLookup(null)} />}
    </main>
  );
}
