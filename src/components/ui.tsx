import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { isOffline } from "../lib/offline";
import { UserError } from "../lib/userError";

/** Runs a change, then reloads the page's data. `error` is what to show when it failed. */
export function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(change: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await change();
      await router.invalidate();
      return true;
    } catch (e) {
      setError(isOffline(e) ? "You're offline. Connect to the internet and try again." : e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, error };
}

/** ["a", "b", "c"] → "a, b and c" */
export const list = (words: string[]) => words.join(", ").replace(/, ([^,]*)$/, " and $1");

/** "12.50" → 1250. Throws a message fit to show. */
export function toMinor(v: unknown) {
  const s = String(v ?? "").replace(/[\s,£$€]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new UserError("Enter an amount like 12.50");
  return Math.round(Number(s) * 100);
}
/** The same for a field that can be left blank, which counts as 0. */
export const toMinorOrNil = (v: unknown) => (String(v ?? "").trim() ? toMinor(v) : 0);
export const fromMinor = (n: number) => (n % 100 ? (n / 100).toFixed(2) : String(n / 100));

/** Green up to `max`, red past it. */
export function Meter({ value, max, from = 0, label }: { value: number; max: number; /** marks the bottom of a range */ from?: number; label: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(max, Math.max(0, value))}>
      <span className={value > max ? "over" : ""} style={{ width: `${pct}%` }} />
      {from > 0 && <i style={{ left: `${(from / max) * 100}%` }} />}
    </div>
  );
}

/** A cost against its budget: green up to the budget, red for anything past it. */
export function CostBar({ cost, budget, label, text }: { cost: number; budget: number; label: string; /** says it in words */ text: string }) {
  const full = Math.max(cost, budget, 1);
  const within = (Math.min(cost, budget) / full) * 100;
  return (
    <div className="meter cost" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={full} aria-valuenow={cost} aria-valuetext={text}>
      <span className="under" style={{ width: `${within}%` }} />
      {cost > budget && <span className="over" style={{ width: `${100 - within}%` }} />}
    </div>
  );
}

/** What's gone from the money left after the plan: green for spending, red for food over its budget and anything past the end. */
export function SpendBar({ spent, foodOver, max, text }: { spent: number; foodOver: number; max: number; /** says it in words */ text: string }) {
  const full = Math.max(max, spent + foodOver, 1);
  const good = Math.min(spent, Math.max(0, max));
  return (
    <div className="meter cost" role="meter" aria-label="Spending this month" aria-valuemin={0} aria-valuemax={full} aria-valuenow={spent + foodOver} aria-valuetext={text}>
      <span className="under" style={{ width: `${(good / full) * 100}%` }} />
      {spent + foodOver > good && <span className="over" style={{ width: `${((spent + foodOver - good) / full) * 100}%` }} />}
    </div>
  );
}

/** A list that stays folded away until it's asked for, so a long one doesn't fill the page. */
export function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return <details className="fold" open={open}><summary>{title}</summary>{children}</details>;
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? <p className="error" role="alert">{error}</p> : null;
}

export const isDark = () =>
  document.documentElement.dataset.theme === "dark" ||
  (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);

/** Switches to light or dark, and remembers it. */
export function saveMode(mode: "light" | "dark") {
  document.documentElement.dataset.theme = mode;
  try {
    localStorage.setItem("theme", mode);
  } catch {
    // storage blocked: the choice lasts until the page is closed
  }
}

/** Sun in light mode, moon in dark mode; a click switches and remembers. Starts from the device's setting. */
export function ThemeToggle() {
  // the icons switch by CSS, so the first paint is right before React knows the theme
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(isDark());
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => setDark(isDark());
    mq.addEventListener("change", follow);
    return () => mq.removeEventListener("change", follow);
  }, []);
  function toggle() {
    const t = isDark() ? "light" : "dark";
    saveMode(t);
    setDark(t === "dark");
  }
  return (
    <button type="button" className="theme-toggle" onClick={toggle} aria-label="Dark mode" aria-pressed={dark} title={dark ? "Switch to light mode" : "Switch to dark mode"}>
      <svg className="sun" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="12" r="4.5" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
      </svg>
      <svg className="moon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
      </svg>
    </button>
  );
}
