// The log of when people topped things up and what they threw away. It's what reminders are suggested from (learned in lib/kitchen.ts).
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { LOG_YEARS } from "../lib/kitchen";
import { addDays, today } from "../lib/plan";
import { orm } from "./db.server";
import { saveWithin } from "./limits.server";
import { kitchenLog } from "./schema";

type Thing = { name: string; item: string | null };
/** Takes out what's too old. Goes along with every write that adds to the log. */
export const dropOldLog = (userId: number) => orm.delete(kitchenLog).where(and(eq(kitchenLog.userId, userId), lt(kitchenLog.date, addDays(today(), -365 * LOG_YEARS))));
export const topUpRow = (userId: number, { name, item }: Thing, qty: number) => orm.insert(kitchenLog).values({ userId, date: today(), kind: "topped", name, item, qty });

/** Logs that there's more than before. Pressing + a few times in a day is one top-up. */
export async function addToppedUp(userId: number, x: Thing, more: number) {
  if (more <= 0) return;
  const had = await orm.update(kitchenLog).set({ qty: sql`${kitchenLog.qty} + ${more}` }).where(and(
    eq(kitchenLog.userId, userId), eq(kitchenLog.date, today()), eq(kitchenLog.kind, "topped"), eq(kitchenLog.name, x.name), x.item === null ? isNull(kitchenLog.item) : eq(kitchenLog.item, x.item),
  )).returning({ id: kitchenLog.id });
  if (!had.length) await saveWithin(userId, "kitchenLog", [dropOldLog(userId), topUpRow(userId, x, more)]);
}
