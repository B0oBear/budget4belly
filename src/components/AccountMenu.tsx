import { Link, useRouter } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { openFresh } from "../lib/fresh";
import { CHANGE_DAYS } from "../lib/offline";
import { leave, useSaved } from "../lib/offlineStore";
import { signOut, type User } from "../server/auth";
import { Dialog } from "./Dialog";
import { InstallSteps, isInstalled, promptInstall } from "./InstallApp";
import { ThemePicker } from "./ThemePicker";
import { ErrorLine, ThemeToggle, useRun } from "./ui";

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "?";

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const LINKS = [
  { to: "/profile", label: "Profile", icon: <Icon><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></Icon> },
  { to: "/food", label: "Food needs", icon: <Icon><path d="M12 7c-4-3-9 0-8 6 1 5 4 8 6 8 1 0 1.5-.5 2-.5s1 .5 2 .5c2 0 5-3 6-8 1-6-4-9-8-6Z" /><path d="M12 7c0-2 1-4 3-4" /></Icon> },
  { to: "/setup", label: "Settings", icon: <Icon><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></Icon> },
] as const;

const PRICES = { to: "/prices", label: "Prices", icon: <Icon><path d="M3 12V3h9l9 9-9 9-9-9Z" /><circle cx="7.5" cy="7.5" r="1.5" /></Icon> } as const;

/** The signed-in user's initials in the top bar; a click opens tiles for their own pages and a way to sign out. */
export function AccountMenu({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const [theming, setTheming] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const router = useRouter();
  const { changes } = useSaved(user.id);
  const { run, busy, error } = useRun();

  async function onSignOut(discard = false) {
    // signed out first: if that fails, nothing's lost
    await run(async () => { await signOut(); leave(user.id, discard); await openFresh("/"); });
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    const unsubscribe = router.subscribe("onResolved", () => setOpen(false));
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      unsubscribe();
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, router]);

  const links = user.owner ? [...LINKS, PRICES] : LINKS;
  return (
    <div className="account" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="account-trigger"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Account: ${user.name}`}
        onClick={() => setOpen(!open)}
      >
        <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
      </button>
      {open && (
        <div className="account-panel" id={panelId}>
          {/* a div, not a nav: the top bar styles its nav links as pills */}
          <div className={`account-tiles${links.length === 4 ? " two" : ""}`}>
            {links.map((l) => (
              <Link key={l.to} to={l.to} className="account-tile" activeProps={{ className: "active" }}>
                {l.icon}
                {l.label}
              </Link>
            ))}
          </div>
          <div className="account-foot">
            <span>Light or dark</span>
            <ThemeToggle />
          </div>
          <div className="account-foot">
            <span>Colour themes</span>
            <button type="button" className="small secondary" onClick={() => { setOpen(false); setTheming(true); }}>Choose</button>
          </div>
          {!isInstalled() && (
            <div className="account-foot">
              <span>Use it like an app</span>
              <button type="button" className="small secondary" onClick={async () => { setOpen(false); if (!(await promptInstall())) setInstalling(true); }}>Install</button>
            </div>
          )}
          <div className="account-foot">
            <span>
              Signed in as
              <small>{user.email}</small>
            </span>
            <button
              type="button"
              className="small secondary"
              disabled={busy}
              onClick={() => {
                if (!changes.length) return void onSignOut();
                setOpen(false);
                setLeaving(true);
              }}
            >
              Sign out
            </button>
          </div>
          <ErrorLine error={error} />
        </div>
      )}
      {leaving && (
        <Dialog label="Sign out" onClose={() => { setLeaving(false); trigger.current?.focus(); }}>
          {(close) => (
            <div className="stack">
              <h2>Sign out?</h2>
              {changes.length > 0 ? (
                <p>
                  {changes.length === 1 ? "1 change to your shopping list hasn't" : `${changes.length} changes to your shopping list haven't`} been saved to your account yet.
                  Keep {changes.length === 1 ? "it" : "them"} on this device to send when you next sign in here, for up to {CHANGE_DAYS} days. If you share this device, you may want to discard {changes.length === 1 ? "it" : "them"}.
                </p>
              ) : <p>No shopping list changes are waiting on this device.</p>}
              <ErrorLine error={error} />
              <div className="row">
                <button type="button" disabled={busy} onClick={() => onSignOut()}>{changes.length ? "Keep and sign out" : "Sign out"}</button>
                {changes.length > 0 && <button type="button" className="secondary" disabled={busy} onClick={() => onSignOut(true)}>Discard and sign out</button>}
                <button type="button" className="secondary" disabled={busy} onClick={close}>Cancel</button>
              </div>
            </div>
          )}
        </Dialog>
      )}
      {installing && <InstallSteps onClose={() => { setInstalling(false); trigger.current?.focus(); }} />}
      {theming && <ThemePicker onClose={() => { setTheming(false); trigger.current?.focus(); }} />}
    </div>
  );
}
