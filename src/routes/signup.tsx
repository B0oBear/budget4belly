// Where an invite link goes (lib/invites.ts). Nobody can make an account without one, except the first.
import { createFileRoute, Link, redirect, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthForm } from "../components/AuthForm";
import { readInvite, signUp } from "../server/auth";

export const Route = createFileRoute("/signup")({
  beforeLoad: ({ context }) => {
    if (context.user) throw redirect({ to: "/dashboard" });
  },
  head: () => ({ meta: [{ title: "Your invite | Budget for Your Belly" }] }),
  component: SignUp,
});

type Found = { code: string; invite: Awaited<ReturnType<typeof readInvite>> } | { code: string; error: string };

function SignUp() {
  // the server never gets this part of the address, so it's only looked up once the page is running
  const hash = useLocation({ select: (l) => l.hash });
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    let current = true;
    setFound(null);
    readInvite({ data: { code: hash } }).then(
      (invite) => current && setFound({ code: hash, invite }),
      (e) => current && setFound({ code: hash, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => { current = false; };
  }, [hash]);

  if (!found) return <main className="page narrow"><p role="status">Checking your invite…</p></main>;
  if ("error" in found || !found.invite) {
    return (
      <main className="page narrow">
        <section className="card">
          <h1>{"error" in found ? "We couldn't check your invite" : found.code ? "This invite doesn't work" : "You need an invite"}</h1>
          <p>
            {"error" in found ? found.error
              : found.code ? "It may have been used, cancelled or replaced, or be too old. Check you opened the whole link, or ask whoever sent it for a new one."
              : "New accounts are by invitation only. If you've been sent an invite, open the link in it."}
          </p>
          <p className="muted">Already have an account? <Link to="/login">Sign in</Link></p>
        </section>
      </main>
    );
  }
  const { code, invite } = found;
  return (
    <AuthForm
      key={code}
      title="Create your account"
      action="Create account"
      submit={({ data }) => signUp({ data: { ...data, code } })}
      redirect="/food"
      saved="Your account has been created."
      fields={[
        { name: "name", label: "Name", type: "text", autoComplete: "name" },
        { name: "email", label: "Email", type: "email", autoComplete: "email", ...(invite !== "first" && { value: invite.email, hint: "You'll sign in with this. It's the one your invite was made for." }) },
        { name: "password", label: "Password (8+ characters)", type: "password", autoComplete: "new-password", minLength: 8 },
      ]}
      extra={<p><Link to="/privacy">What we keep about you, and why</Link></p>}
      alt={{ text: "Already have an account?", to: "/login", label: "Sign in" }}
    />
  );
}
