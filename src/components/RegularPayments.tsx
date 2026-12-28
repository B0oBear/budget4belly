import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  allPayments, CATEGORIES_OF, notes, ordinal, paymentsIn, priceOn, QUICK, REPEATS, schedule, totalOf,
  type Bill, type BillKind, type Payment, type Repeat,
} from "../lib/bills";
import { money, type Currency } from "../lib/food";
import { addDays, dayDate, dayName, fullDate, monthName, monthOf, monthOnly } from "../lib/plan";
import { deleteBill, saveBill, setBillPayment, setBillPrice } from "../server/planner";
import { useUndo } from "./Undo";
import { ErrorLine, Fold, fromMinor, toMinor, useRun } from "./ui";

type Start = { name?: string; category?: string; repeats?: Repeat };

const WORDS = {
  cost: {
    title: "Regular Costs", empty: "Add rent, energy, nursery fees and anything else you pay regularly, and when each is due.",
    all: "All your regular costs", past: "Already due", due: "due", add: "Add a regular cost", another: "Add another cost", ideas: "Common costs to add", save: "Add cost",
    name: "Rent", amount: "600", price: "price", changes: "Price changes",
  },
  income: {
    title: "Regular Income", empty: "Add benefits, a second job and anything else you're paid regularly. Your take-home income is already counted, so leave that out.",
    all: "All your regular income", past: "Already paid", due: "paid", add: "Add regular income", another: "Add other income", ideas: "Common income to add", save: "Add income",
    name: "Child Benefit", amount: "100", price: "amount", changes: "Amount changes",
  },
} satisfies Record<BillKind, Record<string, string>>;

/** How many rows show before the rest are folded away. */
const FEW = 4;

/** The regular costs or regular income card. `monthly` is the income from settings, which counts every month. */
export function RegularPayments({ kind, bills, monthly = 0, month, today, currency }: {
  kind: BillKind; bills: Bill[]; monthly?: number; month: string; today: string; currency: Currency;
}) {
  const w = WORDS[kind];
  const { run, busy, error } = useRun();
  const offerUndo = useUndo();
  const [editing, setEditing] = useState<number | Start | null>(null);
  const [paying, setPaying] = useState<Payment | null>(null);
  const fmt = (n: number) => money(n, currency);
  const all = allPayments(bills, month);
  const undated = all.filter((p) => !p.date);
  const past = all.filter((p) => p.date && p.date < today).reverse();
  const ahead = all.filter((p) => p.date && p.date >= today);
  const groups = [
    { c: "Take-home income", total: monthly },
    ...CATEGORIES_OF[kind].map((c) => ({ c, total: totalOf(all.filter((p) => p.bill.category === c)) })),
  ].filter((g) => g.total > 0);
  const quick = QUICK[kind].filter((q) => !bills.some((b) => b.name.toLowerCase() === q.name.toLowerCase()));
  const bill = typeof editing === "number" ? bills.find((b) => b.id === editing) : undefined;
  // prices and dates still to come are judged from the month on show
  const day = monthOf(today) === month ? today : `${month}-01`;

  const payments = (rows: Payment[]) => (
    <ul className="lines">
      {rows.map((p) => (
        <li key={`${p.bill.id} ${p.key}`}>
          <span>
            {p.bill.name}
            <small>
              {[p.date && (p.date === today ? "Today" : dayDate(p.date)), p.skipped ? "Skipped" : p.changed && `Usually ${fmt(p.usual)}`].filter(Boolean).join(", ")}
            </small>
          </span>
          <span>{fmt(p.amount)}</span>
          <button className="link quiet" onClick={() => setPaying(p)} aria-label={`Change ${p.bill.name}${p.date ? ` on ${dayDate(p.date)}` : ` in ${monthOnly(month)}`}`}>Change</button>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="card">
      <h2>{w.title}</h2>
      <ErrorLine error={error} />
      {bills.length === 0 && <p className="muted">{w.empty}</p>}
      {(bills.length > 0 || kind === "income") && (
        <>
          <p className="figure"><strong>{fmt(monthly + totalOf(all))}</strong> in {monthName(month)}</p>
          {all.length > 0 && (
            <p className="muted">
              {[past.length > 0 && `${fmt(totalOf(past))} ${w.past.toLowerCase()}`, ahead.length > 0 && `${fmt(totalOf(ahead))} to come`, undated.length > 0 && `${fmt(totalOf(undated))} with no date set`].filter(Boolean).join(", ")}
            </p>
          )}
          {groups.length > 1 && <dl className="sum pairs">{groups.map((g) => <div key={g.c}><dt>{g.c}</dt><dd>{fmt(g.total)}</dd></div>)}</dl>}
          {ahead.length > 0 && (
            <div>
              <h3>Coming up</h3>
              {payments(ahead.slice(0, FEW))}
              {ahead.length > FEW && <Fold title={`${ahead.length - FEW} more to come`}>{payments(ahead.slice(FEW))}</Fold>}
            </div>
          )}
          {past.length > 0 && <Fold title={`${w.past} (${past.length})`}>{payments(past)}</Fold>}
          {undated.length > 0 && <Fold title={`No date set (${undated.length})`}>{payments(undated)}</Fold>}
          <Fold title={`${w.all} (${bills.length + (kind === "income" ? 1 : 0)})`} open={bills.length < FEW}>
            <ul className="lines">
              {kind === "income" && (
                <li>
                  <span>Take-home income<small>Every month, from your settings</small></span>
                  <span>{fmt(monthly)}</span>
                  <Link to="/setup" aria-label={`${monthly ? "Edit" : "Add"} your take-home income in settings`}>{monthly ? "Edit" : "Add"}</Link>
                </li>
              )}
              {bills.map((b) => {
                const here = paymentsIn(b, month).filter((p) => !p.skipped);
                return (
                  <li key={b.id}>
                    <span>
                      {b.name}
                      <small>{schedule(b)}</small>
                      {here.length > 1 && <small>{here.length} times in {monthOnly(month)}, {fmt(totalOf(here))}</small>}
                      {notes(b, day, fmt).map((n) => <small key={n}>{n}</small>)}
                    </span>
                    <span>{fmt(priceOn(b, day))}</span>
                    <button className="link" onClick={() => setEditing(b.id)} aria-label={`Edit ${b.name}`}>Edit</button>
                    <button className="link quiet" disabled={busy} onClick={() => run(async () => offerUndo(`${b.name} removed`, await deleteBill({ data: { id: b.id } })))} aria-label={`Remove ${b.name}`}>Remove</button>
                  </li>
                );
              })}
            </ul>
          </Fold>
        </>
      )}
      {quick.length > 0 && (
        <Fold title={w.ideas} open={bills.length === 0}>
          <div className="row" role="group" aria-label={w.add}>
            {quick.map((q) => <button key={q.name} className="secondary small" onClick={() => setEditing(q)} aria-label={`Add ${q.name}`}>+ {q.name}</button>)}
          </div>
        </Fold>
      )}
      <div className="row"><button className="small" onClick={() => setEditing({})}>{w.another}</button></div>
      {editing !== null && (typeof editing !== "number" || bill) && (
        <BillDialog kind={kind} bill={bill} start={typeof editing === "number" ? {} : editing} today={today} fmt={fmt} onClose={() => setEditing(null)} />
      )}
      {paying && <PaymentDialog payment={paying} month={month} fmt={fmt} onClose={() => setPaying(null)} />}
    </section>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const close = () => ref.current?.close();
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="cost-title">
      <div className="stack">
        <div className="split">
          <h2 id="cost-title">{title}</h2>
          <button type="button" className="link" onClick={close}>Close</button>
        </div>
        {children(close)}
      </div>
    </dialog>
  );
}

// any Monday, and any January, to turn a weekday or a day of the month into a date
const A_MONDAY = "2024-01-01";
const monthDay = (n: number) => `2024-01-${String(n).padStart(2, "0")}`;

/** When it's due: a weekday, a day of the month, or a date to count from. */
function DueField({ kind, repeats, bill, today }: { kind: BillKind; repeats: Repeat; bill?: Bill; today: string }) {
  const due = bill?.due;
  if (repeats === "week") {
    const days = Array.from({ length: 7 }, (_, i) => addDays(A_MONDAY, i));
    return (
      <label>On<select name="due" defaultValue={days.find((d) => due && dayName(d) === dayName(due)) ?? A_MONDAY}>
        {days.map((d) => <option key={d} value={d}>{dayName(d)}</option>)}
      </select></label>
    );
  }
  if (repeats === "month") {
    return (
      <label>On the<select name="due" defaultValue={due ? monthDay(Number(due.slice(8))) : bill ? "" : monthDay(1)}>
        {Array.from({ length: 31 }, (_, i) => <option key={i} value={monthDay(i + 1)}>{ordinal(i + 1)}</option>)}
        <option value="">No set date</option>
      </select></label>
    );
  }
  // a weekday or day of the month picked before isn't a real due date, so start from today
  return <label>A date it's {WORDS[kind].due}<input name="due" type="date" required defaultValue={due && bill.repeats !== "week" && bill.repeats !== "month" ? due : today} /></label>;
}

function BillDialog({ kind, bill, start, today, fmt, onClose }: { kind: BillKind; bill?: Bill; start: Start; today: string; fmt: (n: number) => string; onClose: () => void }) {
  const { run, busy, error } = useRun();
  const w = WORDS[kind];
  const [repeats, setRepeats] = useState<Repeat>(bill?.repeats ?? start.repeats ?? "month");
  const prices = (bill?.changes ?? []).filter((c) => c.kind === "from").sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Dialog title={bill ? `Edit ${bill.name}` : w.add} onClose={onClose}>
      {(close) => (
        <>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const ok = await run(() => saveBill({
                data: {
                  id: bill?.id ?? null, kind, name: f.get("name"), amount: toMinor(f.get("amount")), category: f.get("category"), repeats,
                  due: f.get("due") || null, starts: f.get("starts") || null, ends: f.get("ends") || null,
                },
              }));
              if (ok) close();
            }}
          >
            <div className="fields">
              <label>Name<input name="name" required maxLength={60} defaultValue={bill?.name ?? start.name} placeholder={w.name} /></label>
              <label>{prices.length ? `Amount before ${fullDate(prices[0].date)}` : "Amount each time"}<input name="amount" required inputMode="decimal" defaultValue={bill && fromMinor(bill.amount)} placeholder={w.amount} /></label>
              <label>Repeats<select value={repeats} onChange={(e) => setRepeats(e.target.value as Repeat)}>
                {Object.entries(REPEATS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select></label>
              <DueField key={repeats} kind={kind} repeats={repeats} bill={bill} today={today} />
              <label>Category<select name="category" defaultValue={bill?.category ?? start.category ?? "Other"}>
                {CATEGORIES_OF[kind].map((c) => <option key={c}>{c}</option>)}
              </select></label>
            </div>
            {repeats === "month" && <p className="muted small">In months without that date, it's {w.due} on the last day.</p>}
            <div className="fields">
              <label>First day (optional)<input name="starts" type="date" defaultValue={bill?.starts ?? ""} /></label>
              <label>Last day (optional)<input name="ends" type="date" defaultValue={bill?.ends ?? ""} /></label>
            </div>
            <p className="muted small">
              {bill ? `Changes here apply to earlier months too. If it's stopping, set a last day. If the ${w.price} is changing, use the ${w.price} change below.` : "Payments outside these dates aren't counted."}
            </p>
            <ErrorLine error={error} />
            <div className="row"><button disabled={busy}>{busy ? "Saving…" : bill ? "Save changes" : w.save}</button></div>
          </form>
          {bill && <PriceChanges bill={bill} prices={prices} fmt={fmt} />}
        </>
      )}
    </Dialog>
  );
}

function PriceChanges({ bill, prices, fmt }: { bill: Bill; prices: Bill["changes"]; fmt: (n: number) => string }) {
  const { run, busy, error } = useRun();
  const w = WORDS[bill.kind];
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        if (await run(() => setBillPrice({ data: { id: bill.id, date: f.get("from"), amount: toMinor(f.get("price")) } }))) form.reset();
      }}
    >
      <h3>{w.changes}</h3>
      {prices.length > 0 && (
        <ul className="lines">
          {prices.map((c) => (
            <li key={c.date}>
              <span>From {fullDate(c.date)}</span><span>{fmt(c.amount)}</span>
              <button type="button" className="link quiet" disabled={busy} onClick={() => run(() => setBillPrice({ data: { id: bill.id, date: c.date, amount: null } }))} aria-label={`Remove the ${w.price} from ${fullDate(c.date)}`}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <div className="fields">
        <label>New amount<input name="price" required inputMode="decimal" placeholder={fromMinor(bill.amount)} /></label>
        <label>From<input name="from" type="date" required /></label>
      </div>
      <ErrorLine error={error} />
      <div className="row"><button className="secondary" disabled={busy}>Add {w.price} change</button></div>
    </form>
  );
}

/** One payment's own amount, or skipping it. */
function PaymentDialog({ payment: p, month, fmt, onClose }: { payment: Payment; month: string; fmt: (n: number) => string; onClose: () => void }) {
  const { run, busy, error } = useRun();
  const when = p.date ? dayDate(p.date) : monthName(month);
  return (
    <Dialog title={`${p.bill.name}, ${when}`} onClose={onClose}>
      {(close) => {
        const save = async (amount: () => number | null) => {
          if (await run(() => setBillPayment({ data: { id: p.bill.id, date: p.key, amount: amount() } }))) close();
        };
        return (
          <form className="form" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void save(() => toMinor(f.get("amount"))); }}>
            <p className="muted">Just for this payment. The others stay the same.</p>
            <label>Amount<input name="amount" required inputMode="decimal" defaultValue={fromMinor(p.skipped ? p.usual : p.amount)} /></label>
            <ErrorLine error={error} />
            <div className="row">
              <button disabled={busy}>{busy ? "Saving…" : "Save amount"}</button>
              {!p.skipped && <button type="button" className="secondary" disabled={busy} onClick={() => save(() => 0)}>Skip this payment</button>}
              {p.changed && <button type="button" className="secondary" disabled={busy} onClick={() => save(() => null)}>Go back to {fmt(p.usual)}</button>}
            </div>
          </form>
        );
      }}
    </Dialog>
  );
}
