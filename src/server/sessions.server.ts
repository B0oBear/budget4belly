// Saving and ending sessions in kv. An account keeps MAX_SESSIONS (lib/session.ts): a new one ends whichever was renewed longest ago.
// kv is a table in the app's database, so each change here is one transaction. That's why this doesn't use kv.set.
import { sql } from "drizzle-orm";
import { MAX_SESSIONS, SESSION_SECONDS, type Session } from "../lib/session";
import { orm } from "./db.server";
import { users } from "./schema";

/**
 * A session's own key doesn't say whose it is, so each has a second row, `sessions:<userId>:<its key>`, which expires with it. That finds one
 * account's without reading everybody's. Sessions from before this get theirs when they're next renewed, and don't count until then.
 */
export const sessionsOf = (userId: number) => `sessions:${userId}:`;

/**
 * Starts a session, or with `renew` gives one its 30 days again. False if it didn't: the account has been deleted, or the session to renew has
 * ended since it was read, and mustn't come back.
 */
export async function keepSession(key: string, session: Session, { renew = false } = {}) {
  const value = JSON.stringify(session);
  const now = Date.now();
  const expires = now + SESSION_SECONDS * 1000;
  const mine = sessionsOf(session.userId);
  // ";" is the character after ":", so this is everything starting with `mine`, found by the table's primary key
  const over = sql`select key from _cresslet_kv where key >= ${mine} and key < ${`${mine.slice(0, -1)};`}
    order by key = ${mine + key} desc, expires_at desc limit -1 offset ${MAX_SESSIONS}`;
  const [saved] = await orm.batch([
    renew
      ? orm.all(sql`update _cresslet_kv set value = ${value}, expires_at = ${expires} where key = ${key} and expires_at > ${now} returning key`)
      : orm.all(sql`insert into _cresslet_kv (key, value, expires_at) select ${key}, ${value}, ${expires} where exists (select 1 from ${users} where id = ${session.userId}) returning key`),
    orm.run(sql`insert into _cresslet_kv (key, value, expires_at) select ${mine + key}, '1', ${expires} where exists (select 1 from _cresslet_kv where key = ${key})
      on conflict (key) do update set expires_at = excluded.expires_at`),
    orm.run(sql`with gone as (${over}) delete from _cresslet_kv where key in (select key from gone union all select substr(key, ${mine.length + 1}) from gone)`),
  ]);
  return saved.length > 0;
}

/** Ends a session. */
export const dropSession = (key: string) =>
  orm.run(sql`delete from _cresslet_kv where key = ${key} or key = (select 'sessions:' || json_extract(value, '$.userId') || ':' || key from _cresslet_kv where key = ${key})`);
