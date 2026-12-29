// The account menu's Profile page: who's signed in, their password and their recovery code, and their data: a copy of it, and deleting the account. The owner can also invite people and let someone back in.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Invites } from "../../components/Invites";
import { CodeToCopy, showRecoveryCode, useWarnOnClose } from "../../components/RecoveryCode";
import { ErrorLine } from "../../components/ui";
import { openFresh, sayDeleted } from "../../lib/fresh";
import { forget } from "../../lib/offlineStore";
import { changePassword, deleteAccount, getInvites, makeHelpCode, makeRecoveryCode, type Result } from "../../server/auth";

export const Route = createFileRoute("/_authed/profile")({
  loader: ({ context }) => (context.user.owner ? getInvites() : []),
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

type Account = ReturnType<typeof useAccount>;

function Password({ run, busy, error }: Account) {
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await run(() => changePassword({ data: { current: f.get("current"), password: f.get("password") } }));
    if (r?.code) showRecoveryCode({ code: r.code, at: r.at, next: "/profile", signedOut: r.signedOut, about: "Password changed. Any other devices have been signed out, and any recovery code you had before has stopped working." });
  }
  return (
    <form className="card form" onSubmit={onSubmit}>
      <h2>Change your password</h2>
      <p className="muted">You'll get a new recovery code too, and any you had before stops working.</p>
      <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
      <label>New password (8+ characters)<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      <ErrorLine error={error} />
      <button disabled={busy}>{busy ? "Saving…" : "Change password"}</button>
    </form>
  );
}

/** Kept with its time of day, so they can tell a code they made from one somebody else did. */
const madeAt = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

function Recovery({ has, at, run, busy, error }: Account & { has: boolean; at: number | null }) {
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const current = new FormData(e.currentTarget).get("current");
    const r = await run(() => makeRecoveryCode({ data: { current } }));
    if (r?.code) showRecoveryCode({ code: r.code, at: r.at, next: "/profile" });
  }
  return (
    <form className="card form" onSubmit={onSubmit}>
      <h2>Recovery code</h2>
      <p className={has ? "muted" : ""}>
        {has ? `${at ? `Your recovery code was made on ${madeAt(at)}.` : "You have a recovery code. It's from before we kept the date, so we can't say when it was made."} If you've lost it, make a new one and the old one stops working.`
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

/** Their password and recovery code: one at a time, because each makes a new code in place of the last. */
function Security({ has, at }: { has: boolean; at: number | null }) {
  const recovery = useAccount();
  const password = useAccount();
  const busy = recovery.busy || password.busy;
  // the old code can stop working before the new one gets here
  useWarnOnClose(busy);
  return (
    <>
      <Recovery {...recovery} busy={busy} has={has} at={at} />
      <Password {...password} busy={busy} />
    </>
  );
}

function YourData({ id }: { id: number }) {
  return (
    <section className="card form">
      <h2>Your data</h2>
      <p className="muted">A copy of what you've told us, as a JSON file: open it in any text editor. It has your budget and food needs in it, so keep it somewhere private.</p>
      <a className="button secondary" href={`/api/my-data?user=${id}`}>Download your data</a>
      <p><Link to="/privacy">What we keep about you, and why</Link></p>
    </section>
  );
}

function DeleteAccount({ id, owner }: { id: number; owner: boolean }) {
  const { run, busy, error } = useAccount();
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const current = new FormData(e.currentTarget).get("current");
    await run(async () => {
      const r = await deleteAccount({ data: { userId: id, current } });
      if (!r.ok) return r;
      forget(id);
      sayDeleted(id);
      return openFresh("/?deleted=true");
    });
  }
  return (
    <details className="card">
      <summary>Delete your account</summary>
      {owner ? (
        <p className="muted">
          This account runs the app, so it can't be deleted here. Your recipes are in everyone's plans, and nobody else can invite people.
        </p>
      ) : (
        <form className="form" onSubmit={onSubmit}>
          <p>
            <strong>This can't be undone.</strong> It deletes your account straight away, with your budget, savings, food needs, meal plans, recipes and shopping lists, including the copy on this device.
            You'll be signed out everywhere. If you might want any of it, download your data first.
          </p>
          <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
          <label className="tick"><input type="checkbox" required />I understand that nobody can get this back</label>
          <ErrorLine error={error} />
          <button disabled={busy}>{busy ? "Deleting…" : "Delete my account for good"}</button>
        </form>
      )}
    </details>
  );
}

function Profile() {
  const { user } = Route.useRouteContext();
  const invites = Route.useLoaderData();
  return (
    <main className="page narrow">
      <h1>Profile</h1>
      <section className="card">
        <dl className="sum">
          <div><dt>Name</dt><dd>{user.name}</dd></div>
          <div><dt>Email</dt><dd>{user.email}</dd></div>
        </dl>
      </section>
      <Security has={user.hasRecoveryCode} at={user.recoveryAt} />
      {user.owner && <Invites invites={invites} />}
      {user.owner && <HelpSomeone />}
      <YourData id={user.id} />
      <DeleteAccount id={user.id} owner={user.owner} />
      <p className="muted small">
        Who you're feeding, your budget and week start are in <Link to="/setup">Settings</Link>.
      </p>
    </main>
  );
}
