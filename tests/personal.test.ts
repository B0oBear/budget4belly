// Deleting an account and downloading its data, on a real SQLite database: the one `npm run dev` uses, in a temporary folder.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";

const stub = (code: string) => `data:text/javascript,${encodeURIComponent(code)}`;
const STUBS: Record<string, string> = { "./auth.server": stub("export class UserError extends Error {}"), "../../drizzle/migrations": stub("export default {}") };
registerHooks({
  resolve(name, context, next) {
    if (STUBS[name]) return { url: STUBS[name], shortCircuit: true };
    return next(/^\.\.?\/.*(?<!\.[jt]s)$/.test(name) && !context.parentURL?.includes("node_modules") ? `${name}.ts` : name, context);
  },
});
const schema = await import("../src/server/schema.ts");
const { erase, PERSONAL, readPersonal } = await import("../src/server/personal.ts");
const { keepForUndo } = await import("../src/server/undo.server.ts");
const { orm } = await import("../src/server/db.server.ts");
const { kv } = await import("cresslet");

const root = new URL("..", import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), "personal-"));
type Db = { exec(sql: string): Promise<void>; run(sql: string, ...p: unknown[]): Promise<unknown>; query(sql: string, ...p: unknown[]): Promise<Record<string, unknown>[]> };
let db: Db;
before(async () => {
  const { createEnv, RUNTIME_KEY } = await import(join(root, "node_modules/cresslet/dist/lib/bindings.js"));
  const env = await createEnv({ dataDir: dir, app: {} });
  (globalThis as Record<symbol, unknown>)[RUNTIME_KEY] = { contract: 2, runtime: "test", paramStyle: "?", env };
  db = env.db;
  for (const f of readdirSync(join(root, "drizzle")).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(root, "drizzle", f), "utf8"));
});
after(() => rmSync(dir, { recursive: true }));

const ME = 4_300_000_000_001, OTHER = 7;
const SECRETS = ["pw-secret", "recovery-secret", "help-secret"];
const tables = Object.values(schema).filter((t) => is(t, SQLiteTable)).map(getTableConfig);
const personal = new Set(Object.values(PERSONAL).map((t) => getTableConfig(t).name));
/** Tables with nobody's own data in. Put a new table here only if that's true of it: otherwise it goes in PERSONAL. */
const SHARED = ["invites", "base_prices", "products", "items"];

/** A row in every table for this person, whatever its columns are. */
async function fill(id: number) {
  await db.run("insert into users (id, email, name, password_hash, recovery_hash, recovery_at, help_hash, help_until, created_at) values (?, ?, 'Sam', ?, ?, 5, ?, 6, 0)", id, id === ME ? "me@example.com" : "other@example.com", ...SECRETS);
  // bills before their changes
  for (const t of tables.filter((t) => personal.has(t.name)).sort((a, b) => a.foreignKeys.length - b.foreignKeys.length)) {
    const cols = t.columns.filter((c) => c.name !== "id");
    const value = (c: (typeof cols)[number]) => {
      if (c.name === "user_id") return id;
      if (c.name === "bill_id") return (db as unknown as { query: Db["query"] }).query("select id from bills where user_id = ?", id).then(([b]) => b.id);
      if (c.name === "recipe_id") return "lentilsoup";
      if (c.name === "item") return "onion";
      if (c.dataType === "json") return c.name === "allergies" ? '["peanuts"]' : "[]";
      if (c.name === "currency") return "GBP";
      return c.dataType === "string" ? "x" : 1;
    };
    await db.run(`insert into ${t.name} (${cols.map((c) => c.name)}) values (${cols.map(() => "?")})`, ...(await Promise.all(cols.map(value))));
  }
}
const rows = async (id: number) => {
  const left: Record<string, number> = {};
  for (const t of tables) {
    const col = t.name === "users" ? "id" : t.columns.find((c) => c.name === "user_id")?.name;
    if (col) left[t.name] = Number((await db.query(`select count(*) as n from ${t.name} where ${col} = ?`, id))[0].n);
  }
  return left;
};
const remove = (id: number, sessionsFrom = 0) => orm.batch(erase(orm, { id, sessionsFrom, limits: [`rl:password:${id}:`, "rl:signin:mine:"] }));

beforeEach(async () => {
  await db.run("delete from users");
  for (const { key } of await kv.list()) await kv.delete(key);
  await fill(ME);
  await fill(OTHER);
});

test("every table is either somebody's, and in the deletion and the download, or shared", () => {
  for (const t of tables) {
    const someones = t.columns.some((c) => c.name === "user_id") || t.foreignKeys.some((f) => f.reference().foreignTable === schema.users);
    if (t.name === "users") continue;
    if (someones) assert.ok(personal.has(t.name), `${t.name} has a row for each person: add it to PERSONAL in src/server/personal.ts, and check what the download says`);
    else assert.ok(SHARED.includes(t.name), `${t.name} is new: does it have anyone's own data in? Add it to PERSONAL in src/server/personal.ts, or to SHARED here`);
  }
});

test("deleting an account leaves nothing of theirs, and everyone else's alone", async () => {
  const had = await rows(OTHER);
  assert.ok(Object.values(await rows(ME)).every((n) => n === 1));
  for (const [key, value] of Object.entries({
    "session:mine": { userId: ME, from: 0 }, "session:mine2": { userId: ME }, "session:theirs": { userId: OTHER, from: 0 }, [`undo:${ME}:a`]: { kind: "todo" }, [`undo:${ME}:a:used`]: 1,
    [`undo:${OTHER}:a`]: {}, [`rl:password:${ME}:ip:1`]: 1, "rl:signin:mine:ip:1": 2, "rl:signin:notmine:ip:1": 2, [`undo:${ME}0:a`]: {},
  })) await kv.set(key, value);
  assert.deepEqual((await remove(ME)).at(-1), [{ id: ME }]);
  assert.ok(Object.values(await rows(ME)).every((n) => n === 0));
  assert.deepEqual(await rows(OTHER), had);
  assert.deepEqual((await kv.list()).map((x) => x.key).sort(), ["rl:signin:notmine:ip:1", "session:theirs", `undo:${ME}0:a`, `undo:${OTHER}:a`].sort());
});

test("it doesn't happen at all if the password changed after it was checked", async () => {
  await db.run("update users set sessions_from = 9 where id = ?", ME);
  await kv.set("session:mine", { userId: ME, from: 9 });
  assert.deepEqual((await remove(ME, 0)).at(-1), []);
  assert.ok(Object.values(await rows(ME)).every((n) => n === 1));
  assert.ok(await kv.get("session:mine"));
});

test("nobody else's rows still name their recipes, whose ids can be used again", async () => {
  const [{ id }] = await db.query("select id from recipes where user_id = ?", ME);
  for (const t of ["meals", "ratings", "recipe_tags", "recipe_exchanges", "recipe_additions"]) await db.run(`update ${t} set recipe_id = ? where user_id = ?`, `own-${id}`, OTHER);
  await remove(ME);
  const left = await rows(OTHER);
  assert.deepEqual(Object.keys(left).filter((t) => !left[t]).sort(), ["meals", "ratings", "recipe_additions", "recipe_exchanges", "recipe_tags"]);
});

test("a request still running can't put anything back", async () => {
  const [todo] = await orm.select().from(schema.todos).limit(1);
  await remove(ME);
  await assert.rejects(async () => { await orm.insert(schema.todos).values({ userId: ME, title: "late", createdAt: 1 }); });
  // as saveFood and saveSettings do, so what they typed isn't in the error, which goes in the server's log
  const late = orm.batch([orm.insert(schema.foodNeeds).values({ userId: ME, diet: "any", allergies: ["private"], intolerances: [], avoid: [] })]);
  await assert.rejects(late, (e: Error) => /FOREIGN KEY/i.test(`${e.message} ${e.cause}`) && !`${e.stack} ${e.cause}`.includes("private"));
  await keepForUndo(ME, { kind: "todo", row: todo });
  assert.deepEqual(await kv.list(), []);
});

test("the download has every table in it, in words, and no secrets", async () => {
  const data = (await readPersonal(orm, ME, null))!;
  const text = JSON.stringify(data);
  for (const [kind] of Object.entries(PERSONAL)) assert.equal((data as unknown as Record<string, unknown[]>)[kind]?.length, 1, kind);
  for (const s of [...SECRETS, String(ME), "other@example.com"]) assert.ok(!text.includes(s), s);
  assert.deepEqual(Object.keys(data.account), ["name", "email", "joined", "recoveryCodeMade"]);
  const { foodNeeds, swappedIngredients, expenses } = data as unknown as Record<string, Record<string, unknown>[]>;
  assert.deepEqual(foodNeeds[0].allergies, ["Peanuts"]);
  assert.equal(swappedIngredients[0].ingredient, "Onions");
  assert.equal(expenses[0].amount, 0.01);
  assert.equal(await readPersonal(orm, 12345, null), null);
});
