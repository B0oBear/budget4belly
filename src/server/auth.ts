// Auth server functions: called from components like normal async functions; their bodies run only on the server
// (TanStack Start replaces them with RPC calls in the client bundle, so the *.server.ts imports never ship).
import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { and, eq, gt, lte, or, sql } from "drizzle-orm";
import { accountLimits, clearCookie, currentUser, endSession, limitGuesses, newRecoveryCode, newUserId, rateLimit, recoveryHashOf, signedOutAfter, startSession, upgradePassword, UserError } from "./auth.server";
import { INVITE_DAYS } from "../lib/invites";
import { isCommon } from "./commonPasswords.server";
import { orm } from "./db.server";
import { hashPassword, NO_ACCOUNT, verifyPassword } from "./passwords.server";
import { erase } from "./personal";
import { invites, users } from "./schema";

export type { User } from "./auth.server";

const str = (v: unknown, name: string, max = 200) => {
  if (typeof v !== "string" || !v.trim()) throw new UserError(`${name} is required`);
  if (v.length > max) throw new UserError(`${name} is too long`);
  return v.trim();
};
const record = (d: unknown) => (d && typeof d === "object" ? (d as Record<string, unknown>) : {});

/** The signed-in user or null (the root route loads it for every page). */
export const getUser = createServerFn({ method: "GET" }).handler(() => currentUser({ renew: true }));

/** For server functions that need a signed-in user: `.middleware([authed])`, then `context.user`. */
export const authed = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const user = await currentUser();
  if (!user) throw new UserError("Sign in first");
  return next({ context: { user } });
});

/**
 * For changes a page can save up and send later (`lib/offlineStore.ts`): each says whose it is in `userId`, and is refused if someone else has signed in since.
 * Pages from before they said it are refused too. Their changes stay on the device until the page is loaded again.
 */
export const authedAs = createMiddleware({ type: "function" }).middleware([authed]).server(async ({ next, context, data }) => {
  const { userId } = record(data);
  if (userId === undefined) {
    // those pages try again as soon as they're refused
    await new Promise((done) => setTimeout(done, 5000));
    throw new UserError("This page is out of date. Reload it to save your changes.");
  }
  if (userId !== context.user.id) throw new UserError("Sign in first");
  return next();
});

/** For server functions only the app's owner may use. */
export const owner = createMiddleware({ type: "function" }).middleware([authed]).server(async ({ next, context }) => {
  if (!context.user.owner) throw new UserError("Only the app's owner can do this");
  return next();
});

/**
 * `code` is a new recovery code, sent this once: only its hash is stored. `at` is when it was made (ms), to tell which is newest.
 * `signedOut`: what they asked for is saved, but they couldn't be signed in, so they have to do that themselves.
 */
export type Result = { ok: true; code?: string; at?: number; signedOut?: boolean } | { ok: false; error: string };
/** Expected failures come back as `{ ok: false, error }` for the form to show; anything else is a real error. */
const userErrors = async (fn: () => Promise<{ code: string; at: number; signedOut?: boolean } | void>): Promise<Result> => {
  try {
    const made = await fn();
    return made ? { ok: true, code: made.code, at: made.at, signedOut: made.signedOut } : { ok: true };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    throw e;
  }
};

/** A password someone is choosing. Not for one they already have, which can be from before a rule here. */
const readPassword = (v: unknown) => {
  const password = typeof v === "string" ? v : "";
  if (password.length < 8) throw new UserError("Password must be at least 8 characters");
  if (password.length > 200) throw new UserError("Password is too long");
  if (isCommon(password)) throw new UserError("That's one of the most common passwords, so it's easy to guess. Choose a different one.");
  return password;
};
/** Throws unless it's the signed-in user's password. Returns their `sessionsFrom`, to check it's still their password when saving. */
const checkPassword = async (userId: number, password: unknown) => {
  // the id is in the scope too: they can only guess at their own account, so others on the same connection shouldn't count
  const right = await limitGuesses(`password:${userId}`, String(userId));
  const row = await orm.select({ passwordHash: users.passwordHash, sessionsFrom: users.sessionsFrom }).from(users).where(eq(users.id, userId)).get();
  if (!row || typeof password !== "string" || !(await verifyPassword(password, row.passwordHash))) throw new UserError("That isn't your current password");
  await right();
  return row.sessionsFrom;
};
/** Their row, if the password is still the one that was checked: it can be changed while a slow check is running. Not by its hash, which signing in can upgrade. */
const stillHas = (userId: number, sessionsFrom: number) => and(eq(users.id, userId), eq(users.sessionsFrom, sessionsFrom));
/** `sessionsFrom` for a new password. Always later than the last one, even if both were set at once: it's how sessions and `stillHas` tell that the password changed. */
const moved = () => sql<number>`max(${Date.now()}, ${users.sessionsFrom} + 1)`;
const CHANGED = "Your password has just been changed. Sign in again with the new one.";

const readEmail = (v: unknown) => {
  const email = str(v, "Email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("Enter a valid email");
  return email;
};

/** The invite with this code, while it works. */
const inviteWith = (codeHash: string) => and(eq(invites.codeHash, codeHash), gt(invites.until, Date.now()));
const NO_INVITE = "This invite has been used, cancelled or replaced, or it's too old. Ask whoever sent it for a new one.";
/** A new copy of the app has nobody to send invites, so its first account doesn't need one. */
const nobodyYet = async () => !(await orm.select({ id: users.id }).from(users).limit(1).get());

/** What the sign-up page can do with the code from a link: whose invite it is, null if it doesn't work, or "first" when nobody has an account yet. */
export const readInvite = createServerFn({ method: "POST" })
  .validator((d: unknown) => ({ code: record(d).code }))
  .handler(async ({ data }): Promise<{ email: string } | "first" | null> => {
    await rateLimit("invite", 30, 600);
    if (await nobodyYet()) return "first";
    if (typeof data.code !== "string" || !data.code || data.code.length > 60) return null;
    return (await orm.select({ email: invites.email }).from(invites).where(inviteWith(await recoveryHashOf(data.code))).get()) ?? null;
  });

/** Only for people with an invite: the account gets the email it was made for, never one they send. The very first account needs none. */
export const signUp = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const r = record(d);
    return { name: r.name, email: r.email, password: r.password, code: r.code };
  })
  .handler(({ data }) =>
    userErrors(async () => {
      const name = str(data.name, "Name", 80);
      const password = readPassword(data.password);
      await rateLimit("signup", 10, 3600);
      const first = await nobodyYet();
      if (!first && (typeof data.code !== "string" || !data.code)) throw new UserError("You need an invite to sign up");
      const invite = first ? null : inviteWith(await recoveryHashOf(str(data.code, "Invite", 60)));
      // before the slow hash. It's checked again below
      if (invite && !(await orm.select({ email: invites.email }).from(invites).where(invite).get())) throw new UserError(NO_INVITE);
      const hash = await hashPassword(password);
      const recovery = await newRecoveryCode();
      // checked and used up in one statement, so a link can't make two accounts
      const used = invite && (await orm.delete(invites).where(invite).returning({ email: invites.email }).get());
      if (invite && !used) throw new UserError(NO_INVITE);
      const email = used ? used.email : readEmail(data.email);
      const row = await orm.insert(users).values({ id: newUserId(), email, name, passwordHash: hash, recoveryHash: recovery.hash, recoveryAt: recovery.at, createdAt: Date.now() })
        .onConflictDoNothing({ target: users.email }).returning({ id: users.id, sessionsFrom: users.sessionsFrom }).get();
      if (!row) throw new UserError("An account with that email already exists");
      return { ...recovery, signedOut: await signedOutAfter("signUp", () => startSession(row)) };
    })
  );

export const signIn = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const r = record(d);
    return { email: r.email, password: r.password };
  })
  .handler(({ data }) =>
    userErrors(async () => {
      const email = str(data.email, "Email", 254).toLowerCase();
      const password = typeof data.password === "string" ? data.password : "";
      // nobody has one this long, and checking megabytes would take longer for an account with an old hash
      if (password.length > 200) throw new UserError("Wrong email or password");
      const right = await limitGuesses("signin", email);
      const user = await orm.select({ id: users.id, passwordHash: users.passwordHash, sessionsFrom: users.sessionsFrom }).from(users)
        .where(eq(users.email, email)).get();
      // checked even when there's no account, so a quick answer doesn't tell people there isn't one
      const matches = await verifyPassword(password, user?.passwordHash ?? NO_ACCOUNT);
      if (!user || !matches) throw new UserError("Wrong email or password");
      await right();
      await upgradePassword(user.id, password, user.passwordHash);
      await startSession(user);
    })
  );

/** Sets a new password with the recovery code, or a one-time code from the owner, signs out everywhere else, and swaps the code for a new one. */
export const recoverAccount = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const r = record(d);
    return { email: r.email, code: r.code, password: r.password };
  })
  .handler(({ data }) =>
    userErrors(async () => {
      const email = str(data.email, "Email", 254).toLowerCase();
      const old = await recoveryHashOf(str(data.code, "Recovery code", 60));
      const password = readPassword(data.password);
      // no limit per account: the codes are too long to guess, and it would let anyone lock the owner out of the way back in
      await rateLimit("recover", 10, 600);
      const passwordHash = await hashPassword(password);
      const recovery = await newRecoveryCode();
      // the code is checked and replaced in one statement, so it can't be used twice
      const row = await orm.update(users).set({ passwordHash, recoveryHash: recovery.hash, recoveryAt: recovery.at, helpHash: null, helpUntil: null, sessionsFrom: moved() })
        .where(and(eq(users.email, email), or(eq(users.recoveryHash, old), and(eq(users.helpHash, old), gt(users.helpUntil, Date.now()))))).returning({ id: users.id, sessionsFrom: users.sessionsFrom }).get();
      if (!row) throw new UserError("That email and recovery code don't match");
      return { ...recovery, signedOut: await signedOutAfter("recoverAccount", () => startSession(row)) };
    })
  );

/** Signs out everywhere else, and swaps the recovery code for a new one: whoever knew the old password could have made the last one. */
export const changePassword = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator((d: unknown) => ({ current: record(d).current, password: record(d).password }))
  .handler(({ data, context }) =>
    userErrors(async () => {
      const password = readPassword(data.password);
      const old = await checkPassword(context.user.id, data.current);
      const passwordHash = await hashPassword(password);
      const recovery = await newRecoveryCode();
      const row = await orm.update(users).set({ passwordHash, recoveryHash: recovery.hash, recoveryAt: recovery.at, helpHash: null, helpUntil: null, sessionsFrom: moved() })
        .where(stillHas(context.user.id, old)).returning({ id: users.id, sessionsFrom: users.sessionsFrom }).get();
      if (!row) throw new UserError(CHANGED);
      const signedOut = await signedOutAfter("changePassword", async () => {
        await endSession();
        await startSession(row);
      });
      return { ...recovery, signedOut };
    })
  );

/** Makes a recovery code, in place of any they had. */
export const makeRecoveryCode = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator((d: unknown) => ({ current: record(d).current }))
  .handler(({ data, context }) =>
    userErrors(async () => {
      const since = await checkPassword(context.user.id, data.current);
      const recovery = await newRecoveryCode();
      const row = await orm.update(users).set({ recoveryHash: recovery.hash, recoveryAt: recovery.at }).where(stillHas(context.user.id, since)).returning({ id: users.id }).get();
      if (!row) throw new UserError(CHANGED);
      return recovery;
    })
  );

const HELP_HOURS = 24;
/** Makes a one-time code for someone who's locked out, in place of any the owner made them before. Their own code, password and sessions stay as they are until it's used. */
export const makeHelpCode = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown) => ({ email: record(d).email, current: record(d).current }))
  .handler(({ data, context }) =>
    userErrors(async () => {
      const email = str(data.email, "Email", 254).toLowerCase();
      // it opens anyone's account, so being signed in isn't enough
      await checkPassword(context.user.id, data.current);
      if (email === context.user.email) throw new UserError("That's your own account. Make yourself a recovery code instead.");
      const help = await newRecoveryCode();
      const row = await orm.update(users).set({ helpHash: help.hash, helpUntil: Date.now() + HELP_HOURS * 3_600_000 })
        .where(eq(users.email, email)).returning({ id: users.id }).get();
      if (!row) throw new UserError("There's no account with that email");
      return help;
    })
  );

/** Who's been invited and hasn't signed up yet, newest first. */
export const getInvites = createServerFn({ method: "GET" })
  .middleware([owner])
  .handler(async () => {
    await orm.delete(invites).where(lte(invites.until, Date.now()));
    return orm.select({ email: invites.email, until: invites.until }).from(invites).orderBy(sql`${invites.until} desc`);
  });

/** Makes the code for someone's invite link, in place of any they had. It's sent this once: only its hash is stored. */
export const makeInvite = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown) => ({ email: record(d).email }))
  .handler(({ data }) =>
    userErrors(async () => {
      const email = readEmail(data.email);
      if (await orm.select({ id: users.id }).from(users).where(eq(users.email, email)).get()) throw new UserError("They already have an account");
      const made = await newRecoveryCode();
      const invite = { codeHash: made.hash, until: Date.now() + INVITE_DAYS * 86_400_000 };
      await orm.insert(invites).values({ email, ...invite }).onConflictDoUpdate({ target: invites.email, set: invite });
      return made;
    })
  );

export const cancelInvite = createServerFn({ method: "POST" })
  .middleware([owner])
  .validator((d: unknown) => ({ email: record(d).email }))
  .handler(({ data }) =>
    userErrors(async () => {
      await orm.delete(invites).where(eq(invites.email, readEmail(data.email)));
    })
  );

/** Deletes their account and everything in it, at once and for good. The page clears the device (`forget`). */
export const deleteAccount = createServerFn({ method: "POST" })
  // the page says whose account it's showing: someone else can have signed in in another tab, with the same password
  .middleware([authedAs])
  .validator((d: unknown) => ({ current: record(d).current }))
  .handler(({ data, context }) =>
    userErrors(async () => {
      const { id, email, owner } = context.user;
      // their recipes are in other people's plans, and nobody else can invite people
      if (owner) throw new UserError("This account runs the app, so it can't be deleted here");
      const sessionsFrom = await checkPassword(id, data.current);
      const done = await orm.batch(erase(orm, { id, sessionsFrom, limits: await accountLimits({ id, email }) }));
      if (!(done.at(-1) as unknown[]).length) throw new UserError(CHANGED);
      // it's gone, and its sessions with it. Nothing after this may fail, or they'd be told it's still there
      clearCookie();
    })
  );

export const signOut = createServerFn({ method: "POST" }).handler(async () => {
  await endSession();
});
