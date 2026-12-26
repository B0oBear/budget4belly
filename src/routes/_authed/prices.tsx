import { createFileRoute, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { ItemForm } from "../../components/ItemForm";
import { PriceCredit } from "../../components/PriceCredit";
import { ShopLookup } from "../../components/ShopLookup";
import { ErrorLine, fromMinor, list, toMinor, useRun } from "../../components/ui";
import { hasAverage, priceNote, type Average } from "../../lib/averages";
import { AISLES, amount, INGREDIENTS, money, type Item } from "../../lib/food";
import { knownId } from "../../lib/recipes";
import { clearBasePrice, fetchAverages, getBasePrices, saveBasePrices } from "../../server/basePrices";
import { deleteItem, getItems } from "../../server/items";

export const Route = createFileRoute("/_authed/prices")({
  beforeLoad: ({ context }) => {
    if (!context.user.owner) throw notFound();
  },
  loader: async () => {
    const [base, items] = await Promise.all([getBasePrices(), getItems()]);
    return { base, items };
  },
  head: () => ({ meta: [{ title: "Prices | Budget for Your Belly" }] }),
  component: Prices,
});

const gbp = (n: number) => money(n, "GBP");

function Prices() {
  const { base, items } = Route.useLoaderData();
  const { run, busy, error } = useRun();
  const [review, setReview] = useState<{ rows: Average[]; missing: string[] } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<"add" | Item | null>(null);
  const [lookup, setLookup] = useState<string | null>(null);
  const now = (id: string) => base[id]?.price ?? INGREDIENTS[id].price;
  const show = (f: typeof form) => {
    setForm(f);
    window.scrollTo(0, 0);
  };
  const isYours = (id: string) => base[id]?.source === "manual" || base[id]?.source === "shop";
  const isBig = (r: Average) => Math.abs(r.price - now(r.item)) > now(r.item) / 2;

  const check = () => run(async () => {
    const { found, missing } = await fetchAverages();
    const rows = found.filter((r) => {
      const b = base[r.item];
      return b?.source !== "ons" || b.price !== r.price || b.pricedOn !== r.pricedOn;
    });
    setReview({ rows, missing });
    // left for the owner to tick: big jumps, and anything that would replace a price they typed or picked
    setPicked(new Set(rows.filter((r) => !isBig(r) && !isYours(r.item)).map((r) => r.item)));
  });
  const save = async () => {
    const data = review!.rows.filter((r) => picked.has(r.item)).map(({ item, price, pricedOn }) => ({ item, price, pricedOn, source: "ons" as const, shop: null }));
    if (await run(() => saveBasePrices({ data }))) setReview(null);
  };
  const toggle = (id: string) => setPicked((old) => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  if (form) {
    const item = form === "add" ? undefined : form;
    return (
      <main className="page medium">
        <h1>{item ? `Change ${item.name}` : "Add an item"}</h1>
        {!item && <p>Everyone can use it in their own recipes, with the price filled in.</p>}
        <ItemForm item={item} price={item && now(item.id)} onDone={() => show(null)} />
      </main>
    );
  }

  return (
    <main className="page medium">
      <div className="split">
        <h1>Prices</h1>
        <button onClick={() => show("add")}>Add an item</button>
      </div>
      <p>What everyone's plans and shopping lists use, unless they've typed their own price. Only you can see this page.</p>
      <ErrorLine error={error} />
      <section className="card">
        <h2>UK average prices</h2>
        {!review ? (
          <>
            <p>Get the latest averages from the Office for National Statistics. You choose which ones to use before anything changes. New ones come out every month.</p>
            <p><button disabled={busy} onClick={check}>{busy ? "Checking…" : "Update prices"}</button></p>
          </>
        ) : (
          <>
            {review.rows.length === 0 ? <p>You already have the latest averages.</p> : (
              <>
                <p>Tick the prices to use. Big changes, and ones you typed in or looked up, start unticked.</p>
                <ul className="lines">
                  {review.rows.map((r) => (
                    <li key={r.item}>
                      <label>
                        <input type="checkbox" checked={picked.has(r.item)} onChange={() => toggle(r.item)} />
                        <span>
                          {INGREDIENTS[r.item].name}, {amount(INGREDIENTS[r.item].pack, INGREDIENTS[r.item].unit)}
                          <small>From "{r.onsName}", {r.onsSize}. {priceNote({ ...r, source: "ons", shop: null })}{isBig(r) && ". Big change"}{isYours(r.item) && ". Replaces your price"}</small>
                        </span>
                      </label>
                      <span>{gbp(now(r.item))} → <strong>{gbp(r.price)}</strong></span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {review.missing.length > 0 && <p className="error">The ONS no longer has a price we can use for {list(review.missing.map((i) => INGREDIENTS[i].name.toLowerCase()))}. Those stay as they are.</p>}
            <div className="row">
              {review.rows.length > 0 && <button disabled={busy || !picked.size} onClick={save}>Use {picked.size} {picked.size === 1 ? "price" : "prices"}</button>}
              <button className="secondary" disabled={busy} onClick={() => setReview(null)}>{review.rows.length ? "Cancel" : "Done"}</button>
            </div>
          </>
        )}
      </section>
      {AISLES.map((aisle) => {
        const here = [...Object.values(INGREDIENTS), ...Object.values(items)].filter((i) => i.aisle === aisle);
        return here.length > 0 && (
          <section key={aisle}>
            <h2>{aisle}</h2>
            <ul className="lines">
              {here.map(({ id, name, pack, unit }) => (
                <li key={id}>
                  <span>{name}<small>{amount(pack, unit)}, {priceNote(base[id])}{!hasAverage(id) && !base[id] && ". No UK average, so look it up or type a price"}{items[id] && ". Added by you"}</small>
                    {items[id] && knownId(name, {}) && <small className="error">This is built in now, so recipes use that one. You can remove yours.</small>}
                  </span>
                  {editing === id ? (
                    <form
                      className="row price"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const v = String(new FormData(e.currentTarget).get("price") ?? "").trim();
                        const ok = await run(async () => (v
                          ? saveBasePrices({ data: [{ item: id, price: toMinor(v), source: "manual", shop: null, pricedOn: "" }] })
                          : clearBasePrice({ data: { item: id } })));
                        if (ok) setEditing(null);
                      }}
                    >
                      <input name="price" inputMode="decimal" autoFocus defaultValue={fromMinor(now(id))} aria-label={`Price of one pack of ${name}. ${items[id] ? "" : "Leave empty to use the estimate."}`} />
                      <button className="small" disabled={busy}>Save</button>
                    </form>
                  ) : (
                    <button className="link" onClick={() => setEditing(id)} aria-label={`${name} ${gbp(now(id))}. Change the price`}>{gbp(now(id))}</button>
                  )}
                  {editing !== id && <button className="link quiet" onClick={() => setLookup(id)} aria-label={`Look up ${name} in the supermarkets`}>Look up</button>}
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
      {lookup && (INGREDIENTS[lookup] ?? items[lookup]) && <ShopLookup key={lookup} ing={INGREDIENTS[lookup] ?? items[lookup]} now={now(lookup)} onClose={() => setLookup(null)} />}
    </main>
  );
}
