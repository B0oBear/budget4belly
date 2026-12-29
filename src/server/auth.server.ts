// Email + password auth. Users live in `db` (the `users` table, through Drizzle); sessions and rate-limit counters in `kv` (both from "cresslet").
// A session is a random token in an HttpOnly cookie; kv stores only its SHA-256, so a copy of the database holds no
// live sessions. Passwords: PBKDF2-SHA256 via Web Crypto (100k iterations is the most workerd allows).
import { kv, secrets } from "cresslet";
import { eq } from "drizzle-orm";
import { deleteCookie, getCookie, getRequestHeader, getRequestUrl, setCookie } from "@tanstack/react-start/server";

import { orm } from "./db.server";
import { users } from "./schema";

/** `owner`: runs the app, and may change the shared prices. */
export type User = { id: number; email: string; name: string; owner: boolean; /** they've made a code for a forgotten password */ hasRecoveryCode: boolean };

const COOKIE = "sid";
/** How long people stay signed in without opening the app. */
const SESSION_DAYS = 30;
const DAY = 86_400_000;
/** `at`: when they signed in, which a new password checks. `renewed`: when its 30 days last started again. Older sessions can be missing either. */
type Session = { userId: number; at?: number; renewed?: number };
const ITERATIONS = 100_000;

const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(await pbkdf2(password, salt, ITERATIONS))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, salt, hash] = stored.split("$");
  if (scheme !== "pbkdf2" || !salt || !hash) return false;
  const want = unb64(hash);
  const got = await pbkdf2(password, unb64(salt), Number(iter));
  let diff = want.length ^ got.length;
  for (let i = 0; i < want.length; i++) diff |= want[i] ^ (got[i] ?? 0);
  return diff === 0;
}

const sha256 = async (s: string) => b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))));
const sessionKey = async (token: string) => `session:${await sha256(token)}`;

export async function startSession(userId: number) {
  await saveSession(b64(crypto.getRandomValues(new Uint8Array(32))), { userId, at: Date.now() });
}

/** Keeps the session for another 30 days, here and in their browser. */
async function saveSession(token: string, session: Session) {
  await kv.set(await sessionKey(token), session, { ttl: SESSION_DAYS * 86400 });
  setCookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: getRequestUrl().protocol === "https:",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function endSession() {
  const token = getCookie(COOKIE);
  if (token) await kv.delete(await sessionKey(token));
  deleteCookie(COOKIE, { path: "/" });
}

/** The signed-in user, or null. `renew` starts their 30 days again, at most once a day. It sets the cookie, so don't use it where something else signs them in or out. */
export async function currentUser({ renew = false } = {}): Promise<User | null> {
  const token = getCookie(COOKIE);
  if (!token) return null;
  const session = await kv.get<Session>(await sessionKey(token));
  if (!session) return null;
  const row = await orm.select({ id: users.id, email: users.email, name: users.name, recoveryHash: users.recoveryHash, sessionsFrom: users.sessionsFrom }).from(users)
    .where(eq(users.id, session.userId)).get();
  if (!row || (session.at ?? 0) < row.sessionsFrom) return null;
  // `at` stays as it was, so a password changed at the same moment still signs this session out
  if (renew && Date.now() - (session.renewed ?? session.at ?? 0) > DAY) await saveSession(token, { ...session, renewed: Date.now() });
  const { recoveryHash, sessionsFrom: _, ...user } = row;
  // sign-up doesn't check that people own their email: only set OWNER_EMAIL once the owner's account exists
  const owner = secrets.optional("OWNER_EMAIL")?.trim().toLowerCase();
  return { ...user, owner: !!owner && user.email === owner, hasRecoveryCode: recoveryHash !== null };
}

// no 0/O, 1/I/L or U, which are easy to misread or miscopy
const LETTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 20;
/** A code like "7KQM-…" that resets a forgotten password, and what to store of it. It's random enough (98 bits) not to need a slow hash. */
export async function newRecoveryCode() {
  let code = "";
  while (code.length < CODE_LENGTH) {
    // 240 is a multiple of 30, so every letter is as likely
    for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 240 && code.length < CODE_LENGTH) code += LETTERS[b % LETTERS.length];
  }
  return { code: code.match(/.{4}/g)!.join("-"), hash: await sha256(code) };
}
/** The stored form of a code someone typed, however they spaced it. */
export const recoveryHashOf = (typed: string) => sha256(typed.toUpperCase().replace(/[^A-Z0-9]/g, ""));

/** An error whose message is safe to show the user. */
export class UserError extends Error {}

/**
 * Counts an attempt and throws once there were more than `max` within `windowSec` (kv counters with a TTL): per client
 * IP, and 10x that for the whole app, a ceiling for when the client IP isn't known.
 */
export async function rateLimit(scope: string, max: number, windowSec: number) {
  const ip = getRequestHeader("cf-connecting-ip") ?? getRequestHeader("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const checks: [string, number][] = [[`rl:${scope}:ip:${ip}`, max], [`rl:${scope}`, max * 10]];
  for (const [key, limit] of checks) {
    if ((await kv.incr(key, 1, { ttl: windowSec })) > limit) {
      throw new UserError("Too many attempts. Try again in a few minutes.");
    }
  }
}

/** The account that runs the app, whose recipes everyone gets. Null when there isn't one. */
export async function ownerId(): Promise<number | null> {
  const email = secrets.optional("OWNER_EMAIL")?.trim().toLowerCase();
  return email ? (await orm.select({ id: users.id }).from(users).where(eq(users.email, email)).get())?.id ?? null : null;
}
