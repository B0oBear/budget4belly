// Saving and ending sessions in kv. An account keeps MAX_SESSIONS (lib/session.ts): a new one ends whichever was renewed longest ago.
// kv is a table in the app's database, so each change here is one transaction. That's why this doesn't use kv.set.
import { kv } from "cresslet";
import { sql } from "drizzle-orm";
import { MAX_SESSIONS, SESSION_SECONDS, type Session } from "../lib/session";
import { orm } from "./db.server";
import { users } from "./schema";

/**
 * A session's own key doesn't say whose it is, so each has a second row, `sessions:<userId>:<its key>`, which expires with it. That finds one
 * account's without reading everybody's. Sessions from before this get theirs when they're next renewed, and don't count until then.
 */
export const sessionsOf = (userId: number) => `sessions:${userId}:`;

/** Ends an account's sessions over the limit, but never `key`. */
export const trim = (userId: number, key: string) => {
  const mine = sessionsOf(userId);
  // ";" is the character after ":", so this is everything starting with `mine`, found by the table's primary key
  return sql`with gone as (select key from _cresslet_kv where key >= ${mine} and key < ${`${mine.slice(0, -1)};`}
      order by key = ${mine + key} desc, expires_at desc limit -1 offset ${MAX_SESSIONS})
    delete from _cresslet_kv where key in (select key from gone union all select substr(key, ${mine.length + 1}) from gone)`;
};

/**
 * Starts a session, or with `renew` gives one its 30 days again. False if it didn't, and nothing has changed: the account has been deleted, its
 * password has changed since they proved who they are, or the session to renew has ended since it was read, and mustn't come back.
 */
export async function keepSession(key: string, session: Session, { renew = false } = {}) {
  const value = JSON.stringify(session);
  const now = Date.now();
  const expires = now + SESSION_SECONDS * 1000;
  // as in `sessionCounts`. One that doesn't count would take the place of one that does
  const counts = sql`exists (select 1 from ${users} where id = ${session.userId} and ${session.from === undefined ? sql`sessions_from <= ${session.at ?? 0}` : sql`sessions_from = ${session.from}`})`;
  const [saved] = await orm.batch([
    renew
      ? orm.all(sql`update _cresslet_kv set value = ${value}, expires_at = ${expires} where key = ${key} and expires_at > ${now} and ${counts} returning key`)
      : orm.all(sql`insert into _cresslet_kv (key, value, expires_at) select ${key}, ${value}, ${expires} where ${counts} returning key`),
    // only if that saved it
    orm.run(sql`insert into _cresslet_kv (key, value, expires_at) select ${sessionsOf(session.userId) + key}, '1', ${expires} where exists (select 1 from _cresslet_kv where key = ${key} and expires_at = ${expires})
      on conflict (key) do update set expires_at = excluded.expires_at`),
    orm.run(trim(session.userId, key)),
  ]);
  return saved.length > 0;
}

/** Ends a session. */
export async function dropSession(key: string) {
  const session = await kv.get<Session>(key);
  // both at once, so one being renewed meanwhile can't leave either behind
  if (session) await orm.run(sql`delete from _cresslet_kv where key in (${key}, ${sessionsOf(session.userId) + key})`);
}
