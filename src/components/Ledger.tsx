import { useState, type ReactNode } from "react";

export type LedgerRow = { id: string; title: string; note: ReactNode; tone?: "is-over" | "is-under"; amount: string; body: ReactNode };

/** A list of amounts that open for their details: underneath on phones, beside the list on wider screens, where one is always open (`start` first). */
export function Ledger({ rows, start, total, top, children }: { rows: LedgerRow[]; start: string; total?: [string, string]; top?: ReactNode; children?: ReactNode }) {
  const [picked, setPicked] = useState(start);
  // phones start with every row closed
  const [open, setOpen] = useState(false);
  const row = rows.find((r) => r.id === picked) ?? rows.find((r) => r.id === start) ?? rows[0];
  return (
    <div className="columns ledger">
      <div>
        {top}
        <div className="card ledger-list">
          {rows.map((r) => {
            const on = r.id === row.id;
            return (
              <div key={r.id} className={on ? "ledger-row on" : "ledger-row"}>
                <button className="ledger-open" aria-expanded={on && open} onClick={() => { setPicked(r.id); setOpen(!(on && open)); }}>
                  <span>{r.title}<small className={r.tone}>{r.note}</small></span>
                  <b className={r.tone === "is-over" ? "is-over" : ""}>{r.amount}</b>
                  <i aria-hidden="true" />
                </button>
                {on && open && <div className="ledger-body">{r.body}</div>}
              </div>
            );
          })}
          {total && <div className="ledger-total"><span>{total[0]}</span><span>{total[1]}</span></div>}
        </div>
        {children}
      </div>
      <section className="card ledger-pane" aria-label={row.title}>
        <h2>{row.title}</h2>
        {row.body}
      </section>
    </div>
  );
}

const DOTS = <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>;

/** One line of a list. Its ••• button does `onMore`, or shows the `actions` as buttons under the line. `more` names it for screen readers. */
export function Line({ name, note, amount, more, onMore, actions = [], children }: {
  name: ReactNode; note?: ReactNode; amount: ReactNode; more: string; onMore?: () => void; actions?: { label: string; run: () => unknown }[]; children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="tap">
      <span>{name}{note && <small>{note}</small>}</span>
      <span className="amount">{amount}</span>
      <button className="more" aria-label={more} aria-expanded={onMore ? undefined : open} onClick={onMore ?? (() => setOpen(!open))}>{DOTS}</button>
      {open && <div className="line-actions">{actions.map((a) => <button key={a.label} className="small secondary" onClick={() => { setOpen(false); a.run(); }}>{a.label}</button>)}</div>}
      {children}
    </li>
  );
}
