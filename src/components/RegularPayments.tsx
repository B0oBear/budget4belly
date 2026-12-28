import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  allPayments, BILL_CATEGORIES, CATEGORIES_OF, notes, ordinal, paymentsIn, priceOn, QUICK, REPEATS, schedule, totalOf,
  type Bill, type BillKind, type Payment, type Repeat,
} from "../lib/bills";
import { addDays, dayDate, dayName, fullDate, monthName, monthOf, monthOnly } from "../lib/plan";
import { deleteBill, saveBill, setBillPayment, setBillPrice } from "../server/planner";
import { Ledger, Line, type LedgerRow } from "./Ledger";
import { useUndo } from "./Undo";
import { ErrorLine, Fold, fromMinor, list, toMinor, useRun } from "./ui";

type Start = { name?: string; category?: string; repeats?: Repeat };
type Fmt = (n: number) => string;

const WORDS = {
  cost: { due: "due", add: "Add a regular cost", ideas: "Common costs to add", save: "Add cost", name: "Rent", amount: "600", price: "price", changes: "Price changes" },
  income: { due: "paid", add: "Add regular income", ideas: "Common income to add", save: "Add income", name: "Child Benefit", amount: "100", price: "amount", changes: "Amount changes" },
} satisfies Record<BillKind, Record<string, string>>;

/** Payments with their dates. Each one can be changed or skipped on its own. */
export function PaymentLines({ rows, month, today, fmt }: { rows: Payment[]; month: string; today: string; fmt: Fmt }) {
  const [paying, setPaying] = useState<Payment | null>(null);
  return (
    <>
      <ul className="lines">
        {rows.map((p) => (
          <Line
            key={`${p.bill.id} ${p.key}`} name={p.bill.name} amount={fmt(p.amount)} onMore={() => setPaying(p)}
            note={[p.date && (p.date === today ? "Today" : dayDate(p.date)), p.skipped ? "Skipped" : p.changed && `Usually ${fmt(p.usual)}`].filter(Boolean).join(", ")}
            more={`Change ${p.bill.name}${p.date ? ` on ${dayDate(p.date)}` : ` in ${monthOnly(month)}`}`}
          />
        ))}
      </ul>
      {paying && <PaymentDialog payment={paying} month={month} fmt={fmt} onClose={() => setPaying(null)} />}
    </>
  );
}

/** The Regular tab: income, then the costs by category. `monthly` is the income from settings, which counts every month. */
export function RegularPayments({ bills, incomes, monthly, month, today, fmt }: { bills: Bill[]; incomes: Bill[]; monthly: number; month: string; today: string; fmt: Fmt }) {
  const { run, busy, error } = useRun();
  const offerUndo = useUndo();
  const [editing, setEditing] = useState<{ kind: BillKind; id?: number; start?: Start } | null>(null);
  const bill = editing?.id === undefined ? undefined : [...bills, ...incomes].find((b) => b.id === editing.id);
  // prices and dates still to come are judged from the month on show
  const day = monthOf(today) === month ? today : `${month}-01`;

  const details = (rows: Bill[], first?: ReactNode) => {
    const payments = allPayments(rows, month);
    return (
      <>
        <ul className="lines">
          {first}
          {rows.map((b) => {
            const here = paymentsIn(b, month).filter((p) => !p.skipped);
            return (
              <Line
                key={b.id} name={b.name} amount={fmt(priceOn(b, day))} more={`Change ${b.name}`}
                note={<>{schedule(b)}{[here.length > 1 && `${here.length} times in ${monthOnly(month)}, ${fmt(totalOf(here))}`, ...notes(b, day, fmt)].filter(Boolean).map((n) => <span key={String(n)}>{n}</span>)}</>}
                actions={[
                  { label: "Edit", run: () => setEditing({ kind: b.kind, id: b.id }) },
                  { label: "Remove", run: () => run(async () => offerUndo(`${b.name} removed`, await deleteBill({ data: { id: b.id } }))) },
                ]}
              />
            );
          })}
        </ul>
        {payments.length > 0 && <Fold title={`Change one payment in ${monthOnly(month)}`}><PaymentLines rows={payments} month={month} today={today} fmt={fmt} /></Fold>}
      </>
    );
  };
  const income = monthly + totalOf(allPayments(incomes, month));
  const costs = totalOf(allPayments(bills, month));
  const rows: LedgerRow[] = [
    {
      id: "Income", title: "Income", amount: fmt(income), note: list([monthly > 0 && "Take-home", ...incomes.map((b) => b.name)].filter((x) => x !== false)) || "None added yet",
      body: details(incomes, (
        <li className="tap">
          <span>Take-home income<small>Every month, from your settings</small></span>
          <span>{fmt(monthly)}</span>
          <Link to="/setup" className="line-link" aria-label={`${monthly ? "Edit" : "Add"} your take-home income in settings`}>{monthly ? "Edit" : "Add"}</Link>
        </li>
      )),
    },
    ...BILL_CATEGORIES.map((c) => ({ c, all: bills.filter((b) => b.category === c) })).filter((g) => g.all.length > 0).map(({ c, all }) => ({
      id: c, title: c, amount: `−${fmt(totalOf(allPayments(all, month)))}`, note: list(all.map((b) => b.name)), body: details(all),
    })),
  ];
  const left = income - costs;

  return (
    <>
      <ErrorLine error={error} />
      {bills.length === 0 && <p className="muted">Add rent, energy, nursery fees and anything else you pay regularly, and when each is due.</p>}
      <Ledger rows={rows} start={rows[1]?.id ?? "Income"} total={["Left after regular costs", left < 0 ? `−${fmt(-left)}` : fmt(left)]}>
        <div className="row">
          <button disabled={busy} onClick={() => setEditing({ kind: "cost" })}>Add a cost</button>
          <button disabled={busy} className="secondary" onClick={() => setEditing({ kind: "income" })}>Add income</button>
        </div>
        {(["cost", "income"] as const).map((kind) => {
          const have = kind === "cost" ? bills : incomes;
          const quick = QUICK[kind].filter((q) => !have.some((b) => b.name.toLowerCase() === q.name.toLowerCase()));
          return quick.length > 0 && (
            <Fold key={kind} title={WORDS[kind].ideas} open={kind === "cost" && bills.length === 0}>
              <div className="chips" role="group" aria-label={WORDS[kind].ideas}>
                {quick.map((q) => <button key={q.name} onClick={() => setEditing({ kind, start: q })} aria-label={`Add ${q.name}`}>+ {q.name}</button>)}
              </div>
            </Fold>
          );
        })}
      </Ledger>
      {editing && (editing.id === undefined || bill) && (
        <BillDialog kind={editing.kind} bill={bill} start={editing.start ?? {}} today={today} fmt={fmt} onClose={() => setEditing(null)} />
      )}
    </>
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
