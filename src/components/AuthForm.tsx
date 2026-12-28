import { Link, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent, type ReactNode } from "react";
import type { Result } from "../server/auth";
import { RecoveryCode } from "./RecoveryCode";

type Field = { name: string; label: string; type: string; autoComplete: string; minLength?: number; hint?: string };

/** Sign-in, sign-up or recovery form: calls `submit` (a server function), shows the recovery code if there's a new one, then goes to `redirect`. */
export function AuthForm(props: {
  title: string;
  fields: Field[];
  submit: (opts: { data: Record<string, string> }) => Promise<Result>;
  action: string;
  redirect: string;
  intro?: ReactNode;
  extra?: ReactNode;
  alt: { text: string; to: "/login" | "/signup"; label: string };
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);

  async function enter() {
    await router.invalidate(); // the root route re-reads the user
    await router.navigate({ to: props.redirect.startsWith("/") ? props.redirect : "/dashboard" });
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      const r = await props.submit({ data });
      if (!r.ok) return setError(r.error);
      // signed in now, but this page has to stay until they've saved the code: it can't be shown again
      if (r.code) return setCode(r.code);
      await enter();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (code) {
    return (
      <main className="page narrow">
        <section className="card form">
          <h1>Save your recovery code</h1>
          <RecoveryCode code={code} onDone={enter} />
        </section>
      </main>
    );
  }
  return (
    <main className="page narrow">
      <form className="card form" onSubmit={onSubmit}>
        <h1>{props.title}</h1>
        {props.intro}
        {props.fields.map((f) => (
          <label key={f.name}>
            {f.label}
            <input name={f.name} type={f.type} autoComplete={f.autoComplete} minLength={f.minLength} required />
            {f.hint && <small>{f.hint}</small>}
          </label>
        ))}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? "…" : props.action}</button>
        {props.extra}
        <p className="muted">
          {props.alt.text} <Link to={props.alt.to}>{props.alt.label}</Link>
        </p>
      </form>
    </main>
  );
}
