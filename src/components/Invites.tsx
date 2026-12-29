import { useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { INVITE_DAYS, inviteLink, inviteMail, inviteText } from "../lib/invites";
import { cancelInvite, makeInvite, type Result } from "../server/auth";
import { ErrorLine } from "./ui";

const day = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Europe/London" });

/** For the owner: makes invite links, which they send themselves, and lists the ones that haven't been used. */
export function Invites({ invites }: { invites: { email: string; until: number }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ email: string; link: string } | null>(null);

  async function run(change: () => Promise<Result>) {
    setBusy(true);
    setError(null);
    try {
      const r = await change();
      if (!r.ok) return setError(r.error);
      return r;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      void router.invalidate();
    }
  }
  async function invite(email: string) {
    const r = await run(() => makeInvite({ data: { email } }));
    if (r?.ok && r.code) setMade({ email, link: inviteLink(location.origin, r.code) });
    return !!r;
  }
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (await invite(String(new FormData(form).get("email")).trim().toLowerCase())) form.reset();
  }
  async function cancel(email: string) {
    if ((await run(() => cancelInvite({ data: { email } }))) && made?.email === email) setMade(null);
  }

  return (
    <section className="card">
      <h2>Invite someone</h2>
      <p className="muted">Only people you invite can make an account. You get a link to send them, which works once, for {INVITE_DAYS} days.</p>
      <form className="form" onSubmit={onSubmit}>
        <label>Their email<input name="email" type="email" autoComplete="off" maxLength={254} required /></label>
        <ErrorLine error={error} />
        <button disabled={busy}>{busy ? "One moment…" : "Make an invite link"}</button>
      </form>
      {made && <SendLink key={made.link} {...made} />}
      {invites.length > 0 && (
        <>
          <h3>Waiting for them to sign up</h3>
          <ul className="lines">
            {invites.map((i) => (
              <li key={i.email}>
                <span>{i.email}<small className="muted">Works until {day(i.until)}</small></span>
                <button type="button" className="link" disabled={busy} aria-label={`Make a new link for ${i.email}`} onClick={() => invite(i.email)}>New link</button>
                <button type="button" className="link" disabled={busy} aria-label={`Cancel the invite for ${i.email}`} onClick={() => cancel(i.email)}>Cancel</button>
              </li>
            ))}
          </ul>
          <p className="muted small">A new link replaces the last one, which stops working.</p>
        </>
      )}
    </section>
  );
}

function SendLink({ email, link }: { email: string; link: string }) {
  const [says, setSays] = useState("");
  return (
    <div className="form" role="group" aria-label={`Invite link for ${email}`}>
      <p role="status" style={{ overflowWrap: "anywhere" }}><strong>The invite for {email} is ready.</strong> Send it to them now, because we can't show the link again.</p>
      <label>Invite link<input readOnly value={link} onFocus={(e) => e.currentTarget.select()} /></label>
      <div className="row">
        <a className="button" href={inviteMail(email, link)}>Email it</a>
        <button type="button" className="secondary" onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setSays("Copied.");
          } catch {
            setSays("Your browser didn't let us copy it. Select the link and copy it instead.");
          }
        }}>Copy the link</button>
        {/* phones, mostly: WhatsApp, texts and so on */}
        {"share" in navigator && (
          <button type="button" className="secondary" onClick={() => navigator.share({ text: inviteText(link) }).catch(() => {})}>Share…</button>
        )}
      </div>
      <p role="status">{says}</p>
      <p className="muted small">"Email it" opens a message in your own email app, ready to send. Anyone with the link can use it, so only send it to them.</p>
    </div>
  );
}
