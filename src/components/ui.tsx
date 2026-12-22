import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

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
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, error };
}

/** "12.50" → 1250. Throws a message fit to show. */
export function toMinor(v: unknown) {
  const s = String(v ?? "").replace(/[\s,£$€]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error("Enter an amount like 12.50");
  return Math.round(Number(s) * 100);
}
export const fromMinor = (n: number) => (n % 100 ? (n / 100).toFixed(2) : String(n / 100));

export function Meter({ value, max, from = 0, label }: { value: number; max: number; /** marks the bottom of a range */ from?: number; label: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(max, Math.max(0, value))}>
      <span className={value > max ? "over" : ""} style={{ width: `${pct}%` }} />
      {from > 0 && <i style={{ left: `${(from / max) * 100}%` }} />}
    </div>
  );
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? <p className="error" role="alert">{error}</p> : null;
}

type Theme = "system" | "light" | "dark";
export function ThemePicker() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    if (t === "light" || t === "dark") setTheme(t);
  }, []);
  function pick(t: Theme) {
    setTheme(t);
    if (t === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem("theme", t);
    } catch {
      // storage blocked: the choice lasts until the page is closed
    }
  }
  return (
    <label className="theme">
      <span>Theme</span>
      <select value={theme} onChange={(e) => pick(e.target.value as Theme)}>
        <option value="system">Match device</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
