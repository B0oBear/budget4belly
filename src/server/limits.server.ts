// Holds each account to the limits in lib/limits.ts.
import { kv } from "cresslet";
import { eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { CHANGES, fullMessage, STORED, type Stored } from "../lib/limits";
import { take } from "../lib/rateLimit";
import { UserError } from "./auth.server";
import { orm } from "./db.server";
import * as schema from "./schema";

const count = (kind: Stored, userId: number) => orm.$count(schema[kind], eq(schema[kind].userId, userId));
/** Throws in SQLite, which undoes the batch it's in, when there are more than `max`. The kind isn't a JSON path ("$" is), so the error names it. */
const guard = (kind: Stored, userId: number, max: number) => orm.all(sql`select json_extract('{}', case when ${count(kind, userId)} > ${max} then ${kind} else '$' end)`);
/** Which kind there were too many of, if that's what this error is. */
const tooMany = (e: unknown): Stored | undefined => {
  if (!(e instanceof Error)) return undefined;
  const kind = /JSON path.*'(\w+)'/i.exec(e.message)?.[1];
  return kind && Object.hasOwn(STORED, kind) ? (kind as Stored) : tooMany(e.cause);
};

/**
 * Makes these writes together, or none of them if this person would end up with too many rows of one of these kinds. Use it for anything that
 * can add rows. Someone already over a limit can still change and delete what they have, just not end up with more. The rows are counted after
 * the writes and in the same transaction, so requests made at once can't get past it.
 */
export async function saveWithin(userId: number, kinds: Stored | Stored[], writes: BatchItem<"sqlite">[]) {
  if (!writes.length) return;
  for (const kind of [kinds].flat()) {
    const had = await count(kind, userId);
    writes = [...writes, guard(kind, userId, Math.max(STORED[kind].max, had))];
  }
  try {
    const [first, ...rest] = writes;
    await orm.batch([first, ...rest]);
  } catch (e) {
    const kind = tooMany(e);
    throw kind ? new UserError(fullMessage(kind)) : e;
  }
}

/** Counts a change by this account, and throws once it has made too many. It's by account, so others on the same connection don't count. */
export async function limitChanges(userId: number) {
  const { over } = await take((key, by, opts) => kv.incr(key, by, opts), [{ key: `rl:changes:${userId}`, ...CHANGES }]);
  if (over) throw new UserError("You're making changes faster than we can keep up with. Wait a few minutes and try again.");
}
