// Server functions for what people have at home. The sums are in lib/kitchen.ts. Ones that need their plan or prices are in planner.ts: planFromKitchen, cookMeal, putAway and throwAway.
import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { isChoice } from "../lib/exchanges";
import { checkKept, checkLasts, checkQty, round } from "../lib/kitchen";
import { addDays, today } from "../lib/plan";
import { UserError } from "../lib/userError";
import { authed } from "./auth";
import { orm } from "./db.server";
import { getItems } from "./items";
import { addToppedUp } from "./kitchenLog.server";
import { changing } from "./limits";
import { saveWithin } from "./limits.server";
import { kitchen, kitchenLog } from "./schema";
import { keepForUndo } from "./undo.server";

const GONE = "That isn't there any more";
const rowId = (d: unknown) => {
  const id = (d as { id?: unknown } | null)?.id;
  if (!Number.isSafeInteger(id) || Number(id) < 1) throw new UserError(GONE);
  return { id: Number(id) };
};
const mine = (id: number, userId: number) => and(eq(kitchen.id, id), eq(kitchen.userId, userId));
const readOne = async (id: number, userId: number) => {
  const row = await orm.select().from(kitchen).where(mine(id, userId)).get();
  if (!row) throw new UserError(GONE);
  return row;
};
/** Having more than before means it's been topped up, so how long it lasts counts from today. */
const sinceFor = (qty: number) => sql`case when ${kitchen.qty} < ${qty} then ${today()} else ${kitchen.since} end`;

/** When they topped things up and what they threw away, over about a year. */
export const getKitchenLog = createServerFn({ method: "GET" })
  .middleware([authed])
  .handler(async ({ context }) => {
    const me = context.user.id;
    const log = await orm.select({ id: kitchenLog.id, date: kitchenLog.date, kind: kitchenLog.kind, name: kitchenLog.name, item: kitchenLog.item, qty: kitchenLog.qty, worth: kitchenLog.worth })
      .from(kitchenLog).where(and(eq(kitchenLog.userId, me), gte(kitchenLog.date, addDays(today(), -400)))).orderBy(desc(kitchenLog.date), desc(kitchenLog.id));
    return { userId: me, log };
  });

/** Adds something, or saves changes to it when it has an id. */
export const saveKept = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const x = (d ?? {}) as { id?: unknown; kept?: unknown };
    return { id: x.id == null ? null : rowId(d).id, kept: checkKept(x.kept) };
  })
  .handler(async ({ data: { id, kept }, context }) => {
    const me = context.user.id;
    const old = id === null ? null : await readOne(id, me);
    // putAway can have given it a custom ingredient, which people can't choose
    if (kept.item !== null && kept.item !== old?.item && !isChoice(kept.item, await getItems())) throw new UserError("Unknown item");
    if (!old) await saveWithin(me, "kitchen", [orm.insert(kitchen).values({ ...kept, since: today(), counted: today(), userId: me })]);
    // in a batch, because an error from a write by itself has what they typed in it, and goes in the server's log
    else await orm.batch([orm.update(kitchen).set({ ...kept, since: sinceFor(kept.qty), counted: today() }).where(mine(old.id, me))]);
    await addToppedUp(me, kept, kept.qty - (old?.qty ?? 0));
  });

/** Sets how much there is now. */
export const setKeptQty = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ ...rowId(d), qty: round(checkQty((d as { qty?: unknown }).qty)) }))
  .handler(async ({ data: { id, qty }, context }) => {
    const me = context.user.id;
    const old = await readOne(id, me);
    await orm.update(kitchen).set({ qty, since: sinceFor(qty), counted: today() }).where(mine(id, me));
    await addToppedUp(me, old, qty - old.qty);
  });

/** They've looked and there's enough, so how long it lasts counts from today. */
export const stillEnough = createServerFn({ method: "POST" })
  .middleware([changing]).validator(rowId)
  .handler(async ({ data, context }) => {
    await orm.update(kitchen).set({ since: today() }).where(mine(data.id, context.user.id));
  });

/** Takes up the suggested reminder, or turns suggestions for this off when `lasts` is null. */
export const answerHint = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ ...rowId(d), lasts: checkLasts((d as { lasts?: unknown }).lasts) }))
  .handler(async ({ data: { id, lasts }, context }) => {
    await orm.update(kitchen).set(lasts === null ? { hints: false } : { lasts }).where(mine(id, context.user.id));
  });

export const deleteKept = createServerFn({ method: "POST" })
  .middleware([changing]).validator(rowId)
  .handler(async ({ data, context }) => {
    const row = await orm.delete(kitchen).where(mine(data.id, context.user.id)).returning().get();
    return row ? keepForUndo(context.user.id, { kind: "kitchen", row }) : null;
  });

/** Takes something off the list of what they threw away. What's in the kitchen stays as it is. */
export const deleteWaste = createServerFn({ method: "POST" })
  .middleware([changing]).validator(rowId)
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const row = await orm.delete(kitchenLog).where(and(eq(kitchenLog.id, data.id), eq(kitchenLog.userId, me), eq(kitchenLog.kind, "wasted"))).returning().get();
    return row ? keepForUndo(me, { kind: "kitchenLog", row }) : null;
  });
