// Runs the real checks against a real SQLite database: the one `npm run dev` uses, in a temporary folder.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { eq } from "drizzle-orm";
import type { OwnRecipe } from "../src/lib/recipes.ts";

const stub = (code: string) => `data:text/javascript,${encodeURIComponent(code)}`;
const STUBS: Record<string, string> = { "./auth.server": stub("export class UserError extends Error {}"), "../../drizzle/migrations": stub("export default {}") };
registerHooks({
  resolve(name, context, next) {
    if (STUBS[name]) return { url: STUBS[name], shortCircuit: true };
    return next(/^\.\.?\/.*(?<!\.[jt]s)$/.test(name) && !context.parentURL?.includes("node_modules") ? `${name}.ts` : name, context);
  },
});
const { inReach } = await import("../src/lib/exchanges.ts");
const { CHANGES, STORED } = await import("../src/lib/limits.ts");
const { limitChanges, saveWithin } = await import("../src/server/limits.server.ts");
const { keepForUndo, putBack } = await import("../src/server/undo.server.ts");
const { orm } = await import("../src/server/db.server.ts");
const { bills, billChanges, expenses, todos, weekBudgets } = await import("../src/server/schema.ts");

const root = new URL("..", import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), "limits-"));
const ME = 1, OTHER = 2;
before(async () => {
  const { createEnv, RUNTIME_KEY } = await import(join(root, "node_modules/cresslet/dist/lib/bindings.js"));
  const env = await createEnv({ dataDir: dir, app: {} });
  (globalThis as Record<symbol, unknown>)[RUNTIME_KEY] = { contract: 2, runtime: "test", paramStyle: "?", env };
  for (const f of readdirSync(join(root, "drizzle")).filter((f) => f.endsWith(".sql")).sort()) await env.db.exec(readFileSync(join(root, "drizzle", f), "utf8"));
  for (const id of [ME, OTHER]) await env.db.run("insert into users (id, email, name, password_hash, created_at) values (?, ?, 'A', '', 0)", id, `${id}@example.com`);
});
after(() => rmSync(dir, { recursive: true }));

const day = (n: number) => new Date(Date.UTC(2020, 0, 1 + n)).toISOString().slice(0, 10);
const weekRow = (n: number, max = 100) => orm.insert(weekBudgets).values({ userId: ME, week: day(n), min: 0, max })
  .onConflictDoUpdate({ target: [weekBudgets.userId, weekBudgets.week], set: { max } });
const weeks = () => orm.$count(weekBudgets, eq(weekBudgets.userId, ME));
const full = /You can keep up to 1,000 weeks with their own budget\. Put some back/;

test("adding stops at the limit, however many are sent at once", async () => {
  const { max } = STORED.weekBudgets;
  await saveWithin(ME, "weekBudgets", Array.from({ length: max - 3 }, (_, n) => weekRow(n)));
  const sent = await Promise.allSettled(Array.from({ length: 20 }, (_, n) => saveWithin(ME, "weekBudgets", [weekRow(max + n)])));
  assert.equal(sent.filter((s) => s.status === "fulfilled").length, 3);
  assert.equal(await weeks(), max);
  await assert.rejects(saveWithin(ME, "weekBudgets", [weekRow(5000)]), full);
  // someone else still has all of theirs
  await saveWithin(OTHER, "weekBudgets", [orm.insert(weekBudgets).values({ userId: OTHER, week: day(0), min: 0, max: 1 })]);
});

test("several together are all saved or none are", async () => {
  await orm.delete(weekBudgets).where(eq(weekBudgets.week, day(0)));
  const had = await weeks();
  await assert.rejects(saveWithin(ME, "weekBudgets", [weekRow(6000), weekRow(6001)]), full);
  assert.equal(await weeks(), had);
  // and it says which kind there are too many of
  const bill = orm.insert(bills).values({ userId: ME, name: "Rent", amount: 1 });
  await assert.rejects(saveWithin(ME, ["bills", "weekBudgets"], [bill, weekRow(6000), weekRow(6001)]), new RegExp(`^Error: ${full.source}`));
  assert.equal(await orm.$count(bills), 0);
});

test("someone already over it can change and swap what they have, but not add", async () => {
  await orm.batch([weekRow(7000), weekRow(7001), weekRow(7002)]);
  const had = await weeks();
  assert.ok(had > STORED.weekBudgets.max);
  await saveWithin(ME, "weekBudgets", [weekRow(7000, 250)]);
  assert.equal((await orm.select().from(weekBudgets).where(eq(weekBudgets.week, day(7000))).get())?.max, 250);
  await saveWithin(ME, "weekBudgets", [orm.delete(weekBudgets).where(eq(weekBudgets.week, day(7001))), weekRow(7003)]);
  await assert.rejects(saveWithin(ME, "weekBudgets", [weekRow(7004)]), full);
  assert.equal(await weeks(), had);
});

test("any other error is passed on as it is", async () => {
  await assert.rejects(saveWithin(ME, "expenses", [orm.insert(expenses).values({ userId: 99, date: day(0), category: "Fun", note: "", amount: 1 })]), /FOREIGN KEY/);
});

test("undo brings a bill back with its changes, and keeps to the limits", async () => {
  await orm.insert(bills).values({ id: 7, userId: OTHER, name: "Theirs", amount: 1 });
  const row = await orm.insert(bills).values({ userId: ME, name: "Rent", amount: 500 }).returning().get();
  const changes = Array.from({ length: 60 }, (_, n) => ({ billId: row.id, userId: ME, kind: "once" as const, date: day(n), amount: n }));
  await orm.delete(bills).where(eq(bills.id, row.id));
  assert.equal(await putBack(ME, await keepForUndo(ME, { kind: "bill", row, changes })), true);
  const back = await orm.select().from(bills).where(eq(bills.userId, ME)).get();
  assert.equal(back?.name, "Rent");
  assert.equal(await orm.$count(billChanges, eq(billChanges.billId, back!.id)), 60);

  const todo = { id: 1, userId: ME, title: "Soap", done: false, createdAt: 1 };
  const token = await keepForUndo(ME, { kind: "todo", row: todo });
  const [first, ...rest] = Array.from({ length: STORED.todos.max }, (_, n) => orm.insert(todos).values({ ...todo, id: undefined, createdAt: n }));
  await orm.batch([first, ...rest]);
  await assert.rejects(putBack(ME, token), /You can keep up to 2,000 extra shopping items/);
  // it's kept for when there's room, and only comes back once
  await orm.delete(todos).where(eq(todos.createdAt, 5));
  const tries = await Promise.all(Array.from({ length: 5 }, () => putBack(ME, token)));
  assert.equal(tries.filter(Boolean).length, 1);
  assert.equal(await putBack(ME, token), false);
  assert.equal(await orm.$count(todos, eq(todos.title, "Soap")), STORED.todos.max);
});

test("changes are limited by account", async () => {
  await Promise.all(Array.from({ length: CHANGES.max }, () => limitChanges(ME)));
  await assert.rejects(limitChanges(ME), /Wait a few minutes/);
  await limitChanges(OTHER);
});

test("only ingredients in a recipe they can see can be priced or ticked off", () => {
  const item = { id: "item-0000000a", name: "Harissa Eggs", pack: 1, unit: "items", price: 0, aisle: "Fridge", kcal: 0, protein: 0, veg: "" };
  const items = { [item.id]: item, "shop-7": { ...item, id: "shop-7", of: "carrot" }, "shop-8": { ...item, id: "shop-8", of: "carrot" } } as unknown as Parameters<typeof inReach>[2];
  const recipe: OwnRecipe = { id: 1, name: "Stew", slot: "dinner", servings: 2, portion: null, mins: 30, category: null, steps: ["Cook it."],
    ingredients: [{ qty: 1, unit: "kg", name: "Chorizo Ring" }, { qty: 2, unit: "item", name: "carrots", product: 7 }] };
  for (const own of [recipe, { ...recipe, shared: true }]) {
    assert.equal(inReach([own], items)("my:g:chorizo ring"), true);
    assert.equal(inReach([own], items)("shop-7"), true);
  }
  // people can swap in or add these to any recipe
  assert.equal(inReach([], items)("carrot"), true);
  assert.equal(inReach([], items)(item.id), true);
  for (const id of ["my:item:chorizo ring", "my:g:anything", "shop-8", "shop-9", "item-ffffffff"]) assert.equal(inReach([recipe], items)(id), false, id);
  assert.equal(inReach([], items)("my:g:chorizo ring"), false);
});
