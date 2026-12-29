// Only invited people can sign up, on a real SQLite database: the one `npm run dev` uses, in a temporary folder.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { before, beforeEach, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const stub = (code: string) => `data:text/javascript,${encodeURIComponent(code)}`;
// server functions as plain ones: the handler gets the `data` and `context` it's called with. Cookies are in `jar`
const STUBS: Record<string, string> = {
  "@tanstack/react-start": stub(`
    const chain = () => ({ middleware: chain, validator: chain, server: chain, handler: (fn) => fn });
    export const createServerFn = chain, createMiddleware = chain;`),
  "@tanstack/react-start/server": stub(`
    const jar = (globalThis.jar = new Map());
    export const getCookie = (n) => jar.get(n), setCookie = (n, v) => { jar.set(n, v); }, deleteCookie = (n) => { jar.delete(n); };
    export const getRequestHeader = () => "203.0.113.1", getRequestUrl = () => new URL("http://localhost/");`),
  "../../drizzle/migrations": stub("export default {}"),
};
registerHooks({
  resolve(name, context, next) {
    if (STUBS[name]) return { url: STUBS[name], shortCircuit: true };
    return next(/^\.\.?\/.*(?<!\.[jt]s)$/.test(name) && !context.parentURL?.includes("node_modules") ? `${name}.ts` : name, context);
  },
});
const auth = await import("../src/server/auth.ts");
const { kv } = await import("cresslet");

type Call = (o: { data: Record<string, string> }) => Promise<import("../src/server/auth.ts").Result>;
const { signUp, makeInvite, cancelInvite } = auth as unknown as Record<"signUp" | "makeInvite" | "cancelInvite", Call>;
const readInvite = auth.readInvite as unknown as (o: { data: { code: string } }) => Promise<unknown>;

const root = fileURLToPath(new URL("..", import.meta.url));
let db: { exec(sql: string): Promise<void>; query(sql: string): Promise<Record<string, unknown>[]> };
before(async () => {
  const { createEnv, RUNTIME_KEY } = await import(pathToFileURL(join(root, "node_modules/cresslet/dist/lib/bindings.js")).href);
  const env = await createEnv({ dataDir: mkdtempSync(join(tmpdir(), "invite-only-")), app: { url: "http://localhost/" } });
  (globalThis as Record<symbol, unknown>)[RUNTIME_KEY] = { contract: 2, runtime: "test", paramStyle: "?", env };
  db = env.db;
  for (const f of readdirSync(join(root, "drizzle")).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(root, "drizzle", f), "utf8"));
  // its table is made when it's first used
  await kv.get("x");
});

const password = "plum-lantern-42";
const signUpWith = (code: string, email = "someone@example.com") => signUp({ data: { name: "Ann", email, password, code } });
const invite = async (email = "ann@example.com") => {
  const r = await makeInvite({ data: { email } });
  assert.ok(r.ok && r.code);
  return r.code;
};
const emails = async () => (await db.query("select email from users order by email")).map((x) => x.email);
beforeEach(async () => {
  await db.exec("delete from users; delete from invites; delete from _cresslet_kv");
  assert.ok((await signUpWith("", "owner@example.com")).ok, "the first account needs no invite");
});

test("nobody else can sign up without a code that works", async () => {
  for (const code of ["", "ABCD-EFGH-JKMN-PQRS-TVWX"]) assert.equal((await signUpWith(code)).ok, false);
  assert.deepEqual(await emails(), ["owner@example.com"]);
});

test("an invite makes one account, with the email it was made for", async () => {
  const code = await invite("Ann@Example.com");
  assert.deepEqual(await readInvite({ data: { code } }), { email: "ann@example.com" });
  const all = await Promise.all([signUpWith(code), signUpWith(code), signUpWith(code)]);
  assert.equal(all.filter((r) => r.ok).length, 1);
  assert.deepEqual(await emails(), ["ann@example.com", "owner@example.com"]);
  assert.equal(await readInvite({ data: { code } }), null);
});

test("an old, cancelled or replaced invite doesn't work", async () => {
  const old = await invite();
  await db.exec("update invites set until = " + (Date.now() - 1));
  assert.equal(await readInvite({ data: { code: old } }), null);
  assert.equal((await signUpWith(old)).ok, false);
  const replaced = await invite();
  const cancelled = await invite();
  assert.equal((await signUpWith(replaced)).ok, false);
  assert.ok((await cancelInvite({ data: { email: "ann@example.com" } })).ok);
  assert.equal((await signUpWith(cancelled)).ok, false);
  assert.deepEqual(await emails(), ["owner@example.com"]);
});

test("someone with an account can't be invited", async () => {
  assert.deepEqual(await makeInvite({ data: { email: "owner@example.com" } }), { ok: false, error: "They already have an account" });
});
