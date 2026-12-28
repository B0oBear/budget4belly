// The account menu's Profile page: who's signed in, their password and their recovery code. The owner can also let someone back in.
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { CodeToCopy, RecoveryCode } from "../../components/RecoveryCode";
import { ErrorLine } from "../../components/ui";
import { changePassword, makeHelpCode, makeRecoveryCode, type Result } from "../../server/auth";

export const Route = createFileRoute("/_authed/profile")({
  head: () => ({ meta: [{ title: "Profile | Budget for Your Belly" }] }),
  component: Profile,
});

/** Runs an account change, and keeps its error for the form. */
function useAccount() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(change: () => Promise<Result>) {
    setBusy(true);
    setError(null);
    try {
      const r = await change();
      if (r.ok) return r;
      setError(r.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
    return null;
  }
  return { run, busy, error };
}

function Password() {
  const { run, busy, error } = useAccount();
  const [done, setDone] = useState(false);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setDone(false);
    if (await run(() => changePassword({ data: { current: f.get("current"), password: f.get("password") } }))) {
      form.reset();
      setDone(true);
    }
  }
  return (
    <form className="card form" onSubmit={onSubmit}>
      <h2>Change your password</h2>
      <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
      <label>New password (8+ characters)<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      <ErrorLine error={error} />
      <button disabled={busy}>{busy ? "Saving…" : "Change password"}</button>
      <p role="status">{done && "Password changed. Any other devices have been signed out."}</p>
    </form>
  );
}

function Recovery({ has }: { has: boolean }) {
  const { run, busy, error } = useAccount();
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const current = new FormData(e.currentTarget).get("current");
    const r = await run(() => makeRecoveryCode({ data: { current } }));
    if (r?.code) setCode(r.code);
  }
  if (code) {
    return (
      <section className="card form">
        <h2>Save your recovery code</h2>
        <RecoveryCode code={code} onDone={async () => {
          await router.invalidate();
          setCode(null);
        }} />
      </section>
    );
  }
  return (
    <form className="card form" onSubmit={onSubmit}>
      <h2>Recovery code</h2>
      <p className={has ? "muted" : ""}>
        {has ? "You have a recovery code. If you've lost it, make a new one and the old one stops working."
          : "You don't have a recovery code yet. Without one, you can't get back in by yourself if you forget your password."}
      </p>
      <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
      <ErrorLine error={error} />
      <button className={has ? "secondary" : ""} disabled={busy}>{busy ? "Making it…" : has ? "Make a new code" : "Get a recovery code"}</button>
    </form>
  );
}

/** For the owner: a one-time code for someone locked out. */
function HelpSomeone() {
  const { run, busy, error } = useAccount();
  const [made, setMade] = useState<{ email: string; code: string } | null>(null);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email")).trim();
    const r = await run(() => makeHelpCode({ data: { email, current: f.get("current") } }));
    if (r?.code) setMade({ email, code: r.code });
  }
  if (made) {
    return (
      <section className="card form">
        <h2 style={{ overflowWrap: "anywhere" }}>One-time code for {made.email}</h2>
        <p>Give them this code privately. On the sign-in page they choose "Forgotten your password?" and use it to set a new one. It works once, for 24 hours, and we can't show it again.</p>
        <CodeToCopy code={made.code} label="Their one-time code" />
        <button type="button" onClick={() => setMade(null)}>Done</button>
      </section>
    );
  }
  return (
    <form className="card form" onSubmit={onSubmit}>
      <h2>Help someone back in</h2>
      <p className="muted">For someone who forgot their password and has no recovery code. Whoever has the code can open the account, so check who's asking first, in person or on a number you already have.</p>
      <label>Their email<input name="email" type="email" autoComplete="off" required /></label>
      <label>Your current password<input name="current" type="password" autoComplete="current-password" required /></label>
      <label className="tick"><input type="checkbox" required />I've checked it's really them</label>
      <ErrorLine error={error} />
      <button className="secondary" disabled={busy}>{busy ? "Making it…" : "Make a one-time code"}</button>
    </form>
  );
}

function Profile() {
  const { user } = Route.useRouteContext();
  return (
    <main className="page narrow">
      <h1>Profile</h1>
      <section className="card">
        <dl className="sum">
          <div><dt>Name</dt><dd>{user.name}</dd></div>
          <div><dt>Email</dt><dd>{user.email}</dd></div>
        </dl>
      </section>
      <Recovery has={user.hasRecoveryCode} />
      <Password />
      {user.owner && <HelpSomeone />}
      <p className="muted small">
        Who you're feeding, your budget and week start are in <Link to="/setup">Settings</Link>.
      </p>
    </main>
  );
}
