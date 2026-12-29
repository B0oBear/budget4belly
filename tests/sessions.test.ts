// How many sessions an account keeps, on a real SQLite database: the one `npm run dev` uses, in a temporary folder.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";

registerHooks({
  resolve(name, context, next) {
    if (name === "../../drizzle/migrations") return { url: "data:text/javascript,export default {}", shortCircuit: true };
    return next(/^\.\.?\/.*(?<!\.[jt]s)$/.test(name) && !context.parentURL?.includes("node_modules") ? `${name}.ts` : name, context);
  },
});
const { dropSession, keepSession, sessionsOf, trim } = await import("../src/server/sessions.server.ts");
const { erase } = await import("../src/server/personal.ts");
const { MAX_SESSIONS } = await import("../src/lib/session.ts");
const { orm } = await import("../src/server/db.server.ts");
const { kv } = await import("cresslet");
const { sql } = await import("drizzle-orm");

const root = new URL("..", import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), "sessions-"));
let db: { exec(sql: string): Promise<void>; run(sql: string, ...p: unknown[]): Promise<unknown>; query(sql: string, ...p: unknown[]): Promise<Record<string, unknown>[]> };
before(async () => {
  const { createEnv, RUNTIME_KEY } = await import(join(root, "node_modules/cresslet/dist/lib/bindings.js"));
  const env = await createEnv({ dataDir: dir, app: {} });
  (globalThis as Record<symbol, unknown>)[RUNTIME_KEY] = { contract: 2, runtime: "test", paramStyle: "?", env };
  db = env.db;
  for (const f of readdirSync(join(root, "drizzle")).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(root, "drizzle", f), "utf8"));
});
after(() => rmSync(dir, { recursive: true }));

// as large as newUserId's, and one that starts with another's digits
const ME = 4_300_000_000_001, OTHER = 43;
beforeEach(async () => {
  await db.run("delete from users");
  for (const { key } of await kv.list()) await kv.delete(key);
  for (const id of [ME, OTHER]) await db.run("insert into users (id, email, name, password_hash, created_at) values (?, ?, 'Sam', 'x', 0)", id, `${id}@example.com`);
});

const start = (name: string, userId = ME) => keepSession(`session:${name}`, { userId, from: 0, at: 1 });
const renew = (name: string, userId = ME) => keepSession(`session:${name}`, { userId, from: 0, at: 1, renewed: 2 }, { renew: true });
/** Makes a session look as if it was last renewed this many days ago. */
const age = (name: string, days: number, userId = ME) => db.run("update _cresslet_kv set expires_at = expires_at - ? where key in (?, ?)", days * 86_400_000, `session:${name}`, `${sessionsOf(userId)}session:${name}`);
const left = async () => (await kv.list("session:")).map((x) => x.key.slice(8)).sort();
/** Every session has its second row, and there are no others. */
const paired = async () => assert.deepEqual((await kv.list(sessionsOf(ME))).map((x) => x.key.slice(sessionsOf(ME).length + 8)).sort(), await left());
const fill = async () => {
  for (let i = 0; i < MAX_SESSIONS; i++) {
    await start(`s${i}`);
    await age(`s${i}`, MAX_SESSIONS - i);
  }
};

test("a session over the limit ends the one renewed longest ago, and nobody else's", async () => {
  await start("theirs", OTHER);
  await age("theirs", 29, OTHER);
  await fill();
  assert.equal(await renew("s0"), true);
  assert.equal(await start("new"), true);
  const now = await left();
  assert.equal(now.length, MAX_SESSIONS + 1);
  assert.ok(now.includes("s0") && now.includes("new") && now.includes("theirs") && !now.includes("s1"));
});

test("sign-ins at the same moment all work, and don't get past the limit or end the one just started", async () => {
  await fill();
  const last = Array.from({ length: 50 }, (_, i) => `n${i}`);
  assert.ok((await Promise.all(last.map((n) => start(n)))).every(Boolean));
  assert.equal((await left()).length, MAX_SESSIONS);
  await paired();
  // even with a clock that's gone back
  for (const n of await left()) await age(n, -1);
  await start("late");
  assert.ok((await left()).includes("late"));
  assert.equal((await left()).length, MAX_SESSIONS);
});

test("renewing doesn't bring back a session that has ended", async () => {
  await start("out");
  await dropSession("session:out");
  assert.deepEqual(await kv.list(), []);
  assert.equal(await renew("out"), false);
  assert.deepEqual(await kv.list(), []);
  await start("expired");
  await age("expired", 31);
  assert.equal(await renew("expired"), false);
});

test("sessions from before the limit keep working, and count once they're renewed", async () => {
  const old = Array.from({ length: MAX_SESSIONS + 5 }, (_, i) => `old${i}`);
  for (const n of old) await kv.set(`session:${n}`, { userId: ME, at: 1 }, { ttl: 86_400 });
  await start("new");
  assert.equal((await left()).length, old.length + 1);
  for (const n of old) assert.equal(await renew(n), true);
  assert.equal((await left()).length, MAX_SESSIONS);
  await paired();
  await dropSession("session:old24");
  await paired();
});

test("deleting an account ends its sessions, and none can start or be renewed after", async () => {
  await start("mine");
  await start("theirs", OTHER);
  await kv.set("session:old", { userId: ME });
  await orm.batch(erase(orm, { id: ME, sessionsFrom: 0, limits: [] }));
  assert.equal(await start("late"), false);
  assert.equal(await renew("mine"), false);
  assert.deepEqual((await kv.list()).map((x) => x.key).sort(), ["session:theirs", `${sessionsOf(OTHER)}session:theirs`].sort());
});

test("one that doesn't count doesn't take the place of one that does", async () => {
  await fill();
  const before = await kv.list();
  // read, then expired before it was renewed
  await kv.set("session:lapsed", { userId: ME, from: 0 }, { ttl: 1 });
  await age("lapsed", 1);
  assert.equal(await renew("lapsed"), false);
  await kv.delete("session:lapsed");
  assert.deepEqual(await kv.list(), before);
  // the password was changed after the old one was checked
  await db.run("update users set sessions_from = 5 where id = ?", ME);
  assert.equal(await start("late"), false);
  assert.equal(await renew("s0"), false);
  assert.equal(await keepSession("session:s0", { userId: ME, at: 4 }, { renew: true }), false);
  assert.deepEqual(await kv.list(), before);
  assert.equal(await keepSession("session:s0", { userId: ME, at: 5 }, { renew: true }), true);
  assert.equal(await keepSession("session:new", { userId: ME, from: 5, at: 6 }), true);
});

test("finding an account's sessions doesn't read everyone's", async () => {
  const plan = (await orm.all<unknown[]>(sql`explain query plan ${trim(ME, "session:x")}`)).map((x) => String(Object.values(x).at(-1)));
  assert.ok(plan.some((x) => /^SEARCH _cresslet_kv .*key>\? AND key<\?/.test(x)), plan.join("; "));
  assert.ok(!plan.some((x) => x.startsWith("SCAN _cresslet_kv")), plan.join("; "));
});
