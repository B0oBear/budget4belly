// What someone just removed, kept in kv for a few minutes so they can have it back.
import { kv } from "cresslet";
import { and, eq, sql } from "drizzle-orm";
import { orm, stillExists } from "./db.server";
import { saveWithin } from "./limits.server";
import { billChanges, bills, expenses, kitchen, kitchenLog, meals, savings, todos } from "./schema";

type Removed =
  | { kind: "bill"; row: typeof bills.$inferSelect; changes: (typeof billChanges.$inferSelect)[] }
  | { kind: "expense"; row: typeof expenses.$inferSelect }
  | { kind: "kitchen"; row: typeof kitchen.$inferSelect }
  | { kind: "kitchenLog"; row: typeof kitchenLog.$inferSelect }
  /** `id` is the kitchen row it came out of, and `log` the record of it. */
  | { kind: "waste"; id: number; log: number; qty: number }
  | { kind: "meals"; rows: (typeof meals.$inferSelect)[] }
  | { kind: "saving"; row: typeof savings.$inferSelect }
  | { kind: "todo"; row: typeof todos.$inferSelect };

/** Longer than the message with the button stays up. */
const KEEP_SECONDS = 600;
const keyOf = (userId: number, token: string) => `undo:${userId}:${token}`;

/** Keeps what was removed, and returns the token that brings it back. */
export async function keepForUndo(userId: number, removed: Removed) {
  const token = crypto.randomUUID();
  await kv.set(keyOf(userId, token), removed, { ttl: KEEP_SECONDS });
  if (!(await stillExists(userId))) await kv.delete(keyOf(userId, token));
  return token;
}

/** Puts it back. False when it's too late, or was put back already. If it can't be saved, it's still kept to try again. */
export async function putBack(userId: number, token: string) {
  const key = keyOf(userId, token);
  const removed = await kv.get<Removed>(key);
  if (!removed) return false;
  // only the first of several at once
  const claim = `${key}:used`;
  if ((await kv.incr(claim, 1, { ttl: KEEP_SECONDS })) > 1) return false;
  try {
    await restore(userId, removed);
  } catch (e) {
    await kv.delete(claim);
    throw e;
  }
  await kv.delete(key);
  return true;
}
/** Rows get a new id, because the old one may have been reused. */
async function restore(userId: number, removed: Removed) {
  if (removed.kind === "bill") {
    const { id: _, ...row } = removed.row;
    await saveWithin(userId, ["bills", "billChanges"], [
      orm.insert(bills).values(row),
      // SQLite gives a new row the highest id. One insert each, because many together would run past its limit on parameters
      ...removed.changes.map((c) => orm.insert(billChanges).values({ ...c, billId: sql`(select max(${bills.id}) from ${bills})` })),
    ]);
  } else if (removed.kind === "expense") {
    const { id: _, ...row } = removed.row;
    await saveWithin(userId, "expenses", [orm.insert(expenses).values(row)]);
  } else if (removed.kind === "kitchen") {
    const { id: _, ...row } = removed.row;
    await saveWithin(userId, "kitchen", [orm.insert(kitchen).values(row)]);
  } else if (removed.kind === "kitchenLog") {
    const { id: _, ...row } = removed.row;
    await saveWithin(userId, "kitchenLog", [orm.insert(kitchenLog).values(row)]);
  } else if (removed.kind === "waste") {
    await orm.batch([
      orm.delete(kitchenLog).where(and(eq(kitchenLog.id, removed.log), eq(kitchenLog.userId, userId))),
      orm.update(kitchen).set({ qty: sql`${kitchen.qty} + ${removed.qty}` }).where(and(eq(kitchen.id, removed.id), eq(kitchen.userId, userId))),
    ]);
  } else if (removed.kind === "meals") {
    // a day may have been given another meal since
    await saveWithin(userId, "meals", [orm.insert(meals).values(removed.rows).onConflictDoNothing()]);
  } else if (removed.kind === "saving") {
    const { id: _, ...row } = removed.row;
    // that week's leftover may have been moved again since
    await saveWithin(userId, "savings", [orm.insert(savings).values(row).onConflictDoNothing()]);
  } else {
    const { id: _, ...row } = removed.row;
    await saveWithin(userId, "todos", [orm.insert(todos).values(row)]);
  }
}
