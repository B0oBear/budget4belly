import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { hold } from "../lib/fresh";

/** A code, with a button to copy it. */
export function CodeToCopy({ code, label }: { code: string; label: string }) {
  const [says, setSays] = useState("");
  return (
    <>
      <p className="code" aria-label={label}><strong>{code}</strong></p>
      <div className="row">
        <button type="button" className="secondary" onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setSays("Copied.");
          } catch {
            setSays("Your browser didn't let us copy it. Write it down instead.");
          }
        }}>Copy the code</button>
        <span role="status">{says}</span>
      </div>
    </>
  );
}

/** `at` is when it was made. `about` is anything to say first. `next` is the page to go to once they've saved it. `signedOut`: they couldn't be signed in, so they do that first. */
type NewCode = { code: string; at?: number; about?: string; next: string; signedOut?: boolean };
let unsaved: NewCode | null = null;
let newest = 0;
const listeners = new Set<() => void>();
const keep = (c: NewCode | null) => {
  unsaved = c;
  listeners.forEach((l) => l());
};
/** Shows a new recovery code in place of every page, the only time it can be seen, until they say they've saved it. */
export function showRecoveryCode(c: NewCode) {
  // a slow answer can come after a newer one, whose code stopped this one working
  if ((c.at ?? 0) < newest) return;
  newest = c.at ?? 0;
  hold(true);
  keep(c);
}

/** The browser asks before they close the page. */
export function useWarnOnClose(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [on]);
}

/** Goes around every page, error pages too: a reload that fails or a redirect would take the code away if it were on one. */
export function UnsavedCode({ children }: { children: ReactNode }) {
  const made = useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, () => unsaved, () => null);
  return made ? <SaveCode key={made.code} {...made} /> : children;
}

const focusOn = (el: HTMLElement | null) => el?.focus();

function SaveCode({ code, about, next, signedOut }: NewCode) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useWarnOnClose(!saved);
  async function onDone() {
    setBusy(true);
    hold(false);
    try {
      // the root route re-reads the user, and loads this page afresh if they've just signed in or out
      await router.navigate(signedOut ? { to: "/login", search: { redirect: next } } : { to: next });
    } finally {
      // a newer one can have come meanwhile, which they haven't saved
      if (unsaved?.code === code) keep(null);
    }
  }
  return (
    <main className="page narrow">
      <section className="card form">
        {/* the form they were in has gone, so take them to this */}
        <h1 tabIndex={-1} ref={focusOn}>Save your recovery code</h1>
        {about && <p>{about}</p>}
        {signedOut && <p><strong>We couldn't sign you in.</strong> Save your code, then sign in with the password you just chose.</p>}
        <p>If you forget your password, you'll need this code to set a new one. Write it down or keep it in a password manager. We can't show it again.</p>
        <CodeToCopy code={code} label="Your recovery code" />
        <label className="tick">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          I've saved my recovery code
        </label>
        <button type="button" disabled={!saved || busy} onClick={onDone}>Continue</button>
      </section>
    </main>
  );
}
