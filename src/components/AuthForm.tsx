import { Link, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent, type ReactNode } from "react";
import type { Result } from "../server/auth";
import { showRecoveryCode } from "./RecoveryCode";

/** `value` is for one they can see but not change. */
type Field = { name: string; label: string; type: string; autoComplete: string; minLength?: number; hint?: string; value?: string };

/** Sign-in, sign-up or recovery form: calls `submit` (a server function), shows the recovery code if there's a new one, then goes to `redirect`. */
export function AuthForm(props: {
  title: string;
  fields: Field[];
  submit: (opts: { data: Record<string, string> }) => Promise<Result>;
  action: string;
  redirect: string;
  /** what to say worked, if they couldn't be signed in afterwards */
  saved?: string;
  intro?: ReactNode;
  extra?: ReactNode;
  alt?: { text: string; to: "/login"; label: string };
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const next = props.redirect.startsWith("/") ? props.redirect : "/dashboard";

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      const r = await props.submit({ data });
      if (!r.ok) return setError(r.error);
      if (r.code) return showRecoveryCode({ code: r.code, at: r.at, next, signedOut: r.signedOut, about: r.signedOut ? props.saved : undefined });
      // the root route sees that someone else is signed in, and loads this page afresh
      await router.navigate({ to: next });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <form className="card form" onSubmit={onSubmit}>
        <h1>{props.title}</h1>
        {props.intro}
        {props.fields.map((f) => (
          <label key={f.name}>
            {f.label}
            <input name={f.name} type={f.type} autoComplete={f.autoComplete} minLength={f.minLength} value={f.value} readOnly={f.value !== undefined} required />
            {f.hint && <small>{f.hint}</small>}
          </label>
        ))}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? "…" : props.action}</button>
        {props.extra}
        {props.alt && (
          <p className="muted">
            {props.alt.text} <Link to={props.alt.to}>{props.alt.label}</Link>
          </p>
        )}
      </form>
    </main>
  );
}
