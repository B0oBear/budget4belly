import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  allPayments, BILL_CATEGORIES, notes, ordinal, paymentsIn, priceOn, QUICK_BILLS, REPEATS, schedule, totalOf,
  type Bill, type Payment, type Repeat,
} from "../lib/bills";
import { money, type Currency } from "../lib/food";
import { addDays, dayDate, dayName, fullDate, monthName, monthOf, monthOnly } from "../lib/plan";
import { deleteBill, saveBill, setBillPayment, setBillPrice } from "../server/planner";
import { ErrorLine, fromMinor, toMinor, useRun } from "./ui";

type Start = { name?: string; category?: string; repeats?: Repeat };

export function RegularCosts({ bills, month, today, currency }: { bills: Bill[]; month: string; today: string; currency: Currency }) {
  const { run, busy, error } = useRun();
  const [editing, setEditing] = useState<number | Start | null>(null);
  const [paying, setPaying] = useState<Payment | null>(null);
  const fmt = (n: number) => money(n, currency);
  const all = allPayments(bills, month);
  const undated = all.filter((p) => !p.date);
  const past = all.filter((p) => p.date && p.date < today).reverse();
  const ahead = all.filter((p) => p.date && p.date >= today);
  const groups = BILL_CATEGORIES.map((c) => ({ c, total: totalOf(all.filter((p) => p.bill.category === c)) })).filter((g) => g.total > 0);
  const quick = QUICK_BILLS.filter((q) => !bills.some((b) => b.name.toLowerCase() === q.name.toLowerCase()));
  const bill = typeof editing === "number" ? bills.find((b) => b.id === editing) : undefined;
  // prices and dates still to come are judged from the month on show
  const day = monthOf(today) === month ? today : `${month}-01`;

  const payments = (title: string, rows: Payment[]) => rows.length > 0 && (
    <div>
      <h3>{title}</h3>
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
    </div>
  );

  return (
    <section className="card">
      <h2>Regular Costs</h2>
      <ErrorLine error={error} />
      {bills.length === 0 ? <p className="muted">Add rent, energy, nursery fees and anything else you pay regularly, and when each is due.</p> : (
        <>
          <p className="figure"><strong>{fmt(totalOf(all))}</strong> in {monthName(month)}</p>
          {all.length > 0 && (
            <p className="muted">
              {[past.length > 0 && `${fmt(totalOf(past))} already due`, ahead.length > 0 && `${fmt(totalOf(ahead))} to come`, undated.length > 0 && `${fmt(totalOf(undated))} with no date set`].filter(Boolean).join(", ")}
            </p>
          )}
          {groups.length > 1 && <dl className="sum">{groups.map((g) => <div key={g.c}><dt>{g.c}</dt><dd>{fmt(g.total)}</dd></div>)}</dl>}
          {payments("Coming up", ahead)}
          {payments("Already due", past)}
          {payments("No date set", undated)}
          <div>
            <h3>All your regular costs</h3>
            <ul className="lines">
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
                    <button className="link quiet" disabled={busy} onClick={() => run(() => deleteBill({ data: { id: b.id } }))} aria-label={`Remove ${b.name}`}>Remove</button>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
      <div className="row" role="group" aria-label="Add a regular cost">
        {quick.map((q) => <button key={q.name} className="secondary small" onClick={() => setEditing(q)} aria-label={`Add ${q.name}`}>+ {q.name}</button>)}
        <button className="small" onClick={() => setEditing({})}>Add another cost</button>
      </div>
      {editing !== null && (typeof editing !== "number" || bill) && (
        <BillDialog bill={bill} start={typeof editing === "number" ? {} : editing} today={today} fmt={fmt} onClose={() => setEditing(null)} />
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
function DueField({ repeats, bill, today }: { repeats: Repeat; bill?: Bill; today: string }) {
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
  return <label>A date it's due<input name="due" type="date" required defaultValue={due && bill.repeats !== "week" && bill.repeats !== "month" ? due : today} /></label>;
}

function BillDialog({ bill, start, today, fmt, onClose }: { bill?: Bill; start: Start; today: string; fmt: (n: number) => string; onClose: () => void }) {
  const { run, busy, error } = useRun();
  const [repeats, setRepeats] = useState<Repeat>(bill?.repeats ?? start.repeats ?? "month");
  const prices = (bill?.changes ?? []).filter((c) => c.kind === "from").sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Dialog title={bill ? `Edit ${bill.name}` : "Add a regular cost"} onClose={onClose}>
      {(close) => (
        <>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const ok = await run(() => saveBill({
                data: {
                  id: bill?.id ?? null, name: f.get("name"), amount: toMinor(f.get("amount")), category: f.get("category"), repeats,
                  due: f.get("due") || null, starts: f.get("starts") || null, ends: f.get("ends") || null,
                },
              }));
              if (ok) close();
            }}
          >
            <div className="fields">
              <label>Name<input name="name" required maxLength={60} defaultValue={bill?.name ?? start.name} placeholder="Rent" /></label>
              <label>{prices.length ? `Amount before ${fullDate(prices[0].date)}` : "Amount each time"}<input name="amount" required inputMode="decimal" defaultValue={bill && fromMinor(bill.amount)} placeholder="600" /></label>
              <label>Repeats<select value={repeats} onChange={(e) => setRepeats(e.target.value as Repeat)}>
                {Object.entries(REPEATS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select></label>
              <DueField key={repeats} repeats={repeats} bill={bill} today={today} />
              <label>Category<select name="category" defaultValue={bill?.category ?? start.category ?? "Other"}>
                {BILL_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select></label>
            </div>
            {repeats === "month" && <p className="muted small">In months without that date, it's due on the last day.</p>}
            <div className="fields">
              <label>First day (optional)<input name="starts" type="date" defaultValue={bill?.starts ?? ""} /></label>
              <label>Last day (optional)<input name="ends" type="date" defaultValue={bill?.ends ?? ""} /></label>
            </div>
            <p className="muted small">
              {bill ? "Changes here apply to earlier months too. If it's stopping, set a last day. If the price is changing, use the price change below." : "Payments outside these dates aren't counted."}
            </p>
            <ErrorLine error={error} />
            <div className="row"><button disabled={busy}>{busy ? "Saving…" : bill ? "Save changes" : "Add cost"}</button></div>
          </form>
          {bill && <PriceChanges bill={bill} prices={prices} fmt={fmt} />}
        </>
      )}
    </Dialog>
  );
}

function PriceChanges({ bill, prices, fmt }: { bill: Bill; prices: Bill["changes"]; fmt: (n: number) => string }) {
  const { run, busy, error } = useRun();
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
      <h3>Price changes</h3>
      {prices.length > 0 && (
        <ul className="lines">
          {prices.map((c) => (
            <li key={c.date}>
              <span>From {fullDate(c.date)}</span><span>{fmt(c.amount)}</span>
              <button type="button" className="link quiet" disabled={busy} onClick={() => run(() => setBillPrice({ data: { id: bill.id, date: c.date, amount: null } }))} aria-label={`Remove the price from ${fullDate(c.date)}`}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <div className="fields">
        <label>New amount<input name="price" required inputMode="decimal" placeholder={fromMinor(bill.amount)} /></label>
        <label>From<input name="from" type="date" required /></label>
      </div>
      <ErrorLine error={error} />
      <div className="row"><button className="secondary" disabled={busy}>Add price change</button></div>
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
