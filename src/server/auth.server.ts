// Email + password auth. Users live in `db` (the `users` table, through Drizzle); sessions and rate-limit counters in `kv` (both from "cresslet").
// A session is a random token in an HttpOnly cookie; kv stores only its SHA-256, so a copy of the database holds no
// live sessions. Passwords are in passwords.server.ts.
import { app, kv, secrets } from "cresslet";
import { and, eq } from "drizzle-orm";
import { deleteCookie, getCookie, getRequestHeader, getRequestUrl, setCookie } from "@tanstack/react-start/server";

import { clientOf, type Incr, perClient, type take, takeGuess, takeOne } from "../lib/rateLimit";
import { describe } from "../lib/hideErrors";
import { type Session, SESSION_SECONDS, sessionCounts } from "../lib/session";
import { DEV_COOKIE, sessionCookie } from "../lib/sessionCookie";
import { UserError } from "../lib/userError";
import { orm } from "./db.server";
import { hashPassword, outdated } from "./passwords.server";
import { users } from "./schema";
import { dropSession, keepSession } from "./sessions.server";

/** `owner`: runs the app, and may change the shared prices. */
export type User = { id: number; email: string; name: string; owner: boolean; /** they've made a code for a forgotten password */ hasRecoveryCode: boolean; /** when (ms), or null if it's from before we kept this */ recoveryAt: number | null };

/** Always get the cookie's name and settings from here: they're different on the live app. */
const cookie = () => sessionCookie(app, getRequestUrl());
const DAY = 86_400_000;

const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const sha256 = async (s: string) => b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))));
const sessionKey = async (token: string) => `session:${await sha256(token)}`;

/** `sessionsFrom` must be from the same read or write that proved it's them, so a password changed since then ends this session at once. */
export async function startSession({ id, sessionsFrom }: { id: number; sessionsFrom: number }) {
  // "sid" was the live app's cookie too. It never signs anyone in there now, so end what's left of it
  const old = cookie().name === DEV_COOKIE ? undefined : getCookie(DEV_COOKIE);
  if (old) {
    await dropSession(await sessionKey(old));
    deleteCookie(DEV_COOKIE, { path: "/" });
  }
  const started = await saveSession(b64(crypto.getRandomValues(new Uint8Array(32))), { userId: id, from: sessionsFrom, at: Date.now() });
  // the password was changed, or the account deleted, since they proved who they are
  if (!started) throw new UserError("Your account has just been changed. Sign in again.");
}

/** Keeps the session for another 30 days, here and in their browser. False, with neither changed, if `keepSession` says it's over. */
async function saveSession(token: string, session: Session, opts?: { renew: boolean }) {
  if (!(await keepSession(await sessionKey(token), session, opts))) return false;
  const { name, options } = cookie();
  setCookie(name, token, { ...options, maxAge: SESSION_SECONDS });
  return true;
}

/** Signs this browser out without touching the session itself, so it can't fail. */
export function clearCookie() {
  const { name, options } = cookie();
  deleteCookie(name, options);
}

export async function endSession() {
  const token = getCookie(cookie().name);
  if (token) await dropSession(await sessionKey(token));
  clearCookie();
}

/**
 * For once a new password or account has been saved: does `start`, which signs them in, and returns whether they're signed out because it failed.
 * It doesn't throw, because that would tell them nothing was saved. `where` is for the log.
 */
export async function signedOutAfter(where: string, start: () => Promise<void>) {
  try {
    await start();
    return false;
  } catch (e) {
    console.error(`${where}: saved, but couldn't start a session: ${describe(e)}`);
    // an old one could be for an account someone else signed in to in another tab
    clearCookie();
    return true;
  }
}

/** The signed-in user, or null. `renew` starts their 30 days again, at most once a day. It sets the cookie, so don't use it where something else signs them in or out. */
export async function currentUser({ renew = false } = {}): Promise<User | null> {
  const token = getCookie(cookie().name);
  if (!token) return null;
  const session = await kv.get<Session>(await sessionKey(token));
  if (!session) return null;
  const row = await orm.select({ id: users.id, email: users.email, name: users.name, recoveryHash: users.recoveryHash, recoveryAt: users.recoveryAt, sessionsFrom: users.sessionsFrom }).from(users)
    .where(eq(users.id, session.userId)).get();
  if (!row || !sessionCounts(session, row.sessionsFrom)) return null;
  // `from` and `at` stay as they were, so a password changed at the same moment still signs this session out
  if (renew && Date.now() - (session.renewed ?? session.at ?? 0) > DAY) await saveSession(token, { ...session, renewed: Date.now() }, { renew: true });
  const { recoveryHash, sessionsFrom: _, ...user } = row;
  // nobody checks that people own their email: only set OWNER_EMAIL once the owner's account exists
  const owner = secrets.optional("OWNER_EMAIL")?.trim().toLowerCase();
  return { ...user, owner: !!owner && user.email === owner, hasRecoveryCode: recoveryHash !== null };
}

// no 0/O, 1/I/L or U, which are easy to misread or miscopy
const LETTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 20;
/** A code like "7KQM-…" that resets a forgotten password, what to store of it, and when it was made. It's random enough (98 bits) not to need a slow hash. */
export async function newRecoveryCode() {
  let code = "";
  while (code.length < CODE_LENGTH) {
    // 240 is a multiple of 30, so every letter is as likely
    for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 240 && code.length < CODE_LENGTH) code += LETTERS[b % LETTERS.length];
  }
  return { code: code.match(/.{4}/g)!.join("-"), hash: await sha256(code), at: Date.now() };
}
/** The stored form of a code someone typed, however they spaced it. */
export const recoveryHashOf = (typed: string) => sha256(typed.toUpperCase().replace(/[^A-Z0-9]/g, ""));

export { UserError };

const client = () => clientOf(getRequestHeader("cf-connecting-ip"));
const incr: Incr = (key, by, opts) => kv.incr(key, by, opts);
const allow = ({ over, refund }: Awaited<ReturnType<typeof take>>) => {
  if (over) throw new UserError(`Too many attempts. Try again in ${over.seconds > 600 ? "an hour" : "a few minutes"}.`);
  return refund;
};

/**
 * Counts an attempt and throws once this client has made more than `max` within `windowSec`. Nobody else's attempts
 * count, except that everyone whose address isn't known shares 10x that. To count only failures, call the function it returns after a success.
 */
export const rateLimit = async (scope: string, max: number, windowSec: number) => allow(await takeOne(incr, perClient(scope, client(), max, windowSec)));

/** For guesses at an account's password (limits in `takeGuess`): call it before checking one, and the function it returns if it was right. */
export const limitGuesses = async (scope: string, account: string) => allow(await takeGuess(incr, scope, await sha256(account), client()));

/** What the keys of the counters for one account start with, for deleting it: guesses at its password on Profile and at sign-in, and changes (limits.server.ts). */
export const accountLimits = async ({ id, email }: { id: number; email: string }) => {
  const account = await sha256(email);
  return [`rl:changes:${id}:`, `rl:password:${id}:`, `rl:signin:${account}:`, `rl:signin:account:${account}:`];
};

/** An id for a new account. Random, because SQLite would give a deleted account's to the next one, and with it anything still on its way for the old one: a session, a change from a phone. */
export const newUserId = () => {
  const [a, b] = crypto.getRandomValues(new Uint32Array(2));
  // 2^32 up to 2^52: over any id from when they were counted, and exact as a number
  return ((a % 0xfffff) + 1) * 2 ** 32 + b;
};

/** Stores the password they just signed in with the way new ones are, if it isn't already. Never stops them signing in. */
export async function upgradePassword(userId: number, password: string, stored: string) {
  if (!outdated(stored)) return;
  try {
    const passwordHash = await hashPassword(password);
    // only over the hash that was checked, so a password changed meanwhile stays
    await orm.update(users).set({ passwordHash }).where(and(eq(users.id, userId), eq(users.passwordHash, stored)));
  } catch {
    // not the error itself: it has the hashes in it
    console.error("Couldn't upgrade how a password is stored. It'll be tried again when they next sign in.");
  }
}

/** The account that runs the app, whose recipes everyone gets. Null when there isn't one. */
export async function ownerId(): Promise<number | null> {
  const email = secrets.optional("OWNER_EMAIL")?.trim().toLowerCase();
  return email ? (await orm.select({ id: users.id }).from(users).where(eq(users.email, email)).get())?.id ?? null : null;
}
