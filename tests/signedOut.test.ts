// The session store failing once a password or account has been saved, or an account deleted, on a real SQLite database: the one `npm run dev` uses, in a temporary folder.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, mock, test } from "node:test";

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
const { currentUser } = await import("../src/server/auth.server.ts");
const { kv } = await import("cresslet");

type Result = import("../src/server/auth.ts").Result;
type Call = (o: { data: Record<string, string>; context?: unknown }) => Promise<Result>;
const { signUp, signIn, recoverAccount, changePassword, deleteAccount } = auth as unknown as Record<"signUp" | "signIn" | "recoverAccount" | "changePassword" | "deleteAccount", Call>;
const { jar } = globalThis as unknown as { jar: Map<string, string> };

const root = new URL("..", import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), "signed-out-"));
let db: { exec(sql: string): Promise<void> };
before(async () => {
  const { createEnv, RUNTIME_KEY } = await import(join(root, "node_modules/cresslet/dist/lib/bindings.js"));
  const env = await createEnv({ dataDir: dir, app: { url: "http://localhost/" } });
  (globalThis as Record<symbol, unknown>)[RUNTIME_KEY] = { contract: 2, runtime: "test", paramStyle: "?", env };
  db = env.db;
  for (const f of readdirSync(join(root, "drizzle")).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(root, "drizzle", f), "utf8"));
  // its table is made when it's first used
  await kv.get("x");
});
after(() => rmSync(dir, { recursive: true }));

const email = "ann@example.com", OLD = "plum-lantern-42", NEW = "plum-lantern-43";
/** What someone gets when it worked. */
const ok = (r: Result) => {
  assert.ok(r.ok, JSON.stringify(r));
  return r;
};
const signInWith = (password: string) => signIn({ data: { email, password } });
/** Runs it with sessions that can't be saved or, for `delete`, ended. Returns what it logged too. */
async function broken<T>(does: "insert" | "delete", fn: () => Promise<T>) {
  const row = does === "insert" ? "new" : "old";
  await db.exec(`create trigger broken before ${does} on _cresslet_kv when ${row}.key like 'session:%' begin select raise(abort, 'secret'); end`);
  const error = mock.method(console, "error", () => {});
  try {
    return { result: await fn(), logged: error.mock.calls.map((c) => c.arguments.join(" ")).join("\n") };
  } finally {
    error.mock.restore();
    await db.exec("drop trigger broken");
  }
}
/** It says it worked, gives a code that works, and leaves nobody signed in here. */
async function saved({ result, logged }: { result: Result; logged: string }, where: string, password: string) {
  const { code, signedOut } = ok(result);
  assert.equal(signedOut, true);
  assert.equal(jar.size, 0);
  assert.match(logged, new RegExp(`^${where}: saved, but couldn't start a session: `));
  assert.doesNotMatch(logged, /secret|ann@/);
  ok(await signInWith(password));
  assert.equal((await currentUser())?.email, email);
  assert.ok(!ok(await recoverAccount({ data: { email, code: code!, password: "plum-lantern-44" } })).signedOut);
}

let code = "";
let context: unknown;
beforeEach(async () => {
  await db.exec("delete from users; delete from _cresslet_kv");
  jar.clear();
  const r = ok(await signUp({ data: { name: "Ann", email, password: OLD } }));
  assert.ok(!r.signedOut);
  code = r.code!;
  context = { user: await currentUser() };
});

test("a new account is still said to be made when its session can't be started", async () => {
  await db.exec("delete from users");
  // the cookie is somebody else's, from another tab
  assert.equal(jar.size, 1);
  await saved(await broken("insert", () => signUp({ data: { name: "Ann", email, password: NEW } })), "signUp", NEW);
});

test("a changed password is still said to be changed when the old session can't be ended or a new one started", async () => {
  await saved(await broken("insert", () => changePassword({ data: { current: OLD, password: NEW }, context })), "changePassword", NEW);
  const { user } = context as { user: { id: number } };
  jar.clear();
  ok(await signInWith("plum-lantern-44"));
  await saved(await broken("delete", () => changePassword({ data: { current: "plum-lantern-44", password: NEW }, context: { user } })), "changePassword", NEW);
});

test("a password set with a recovery code is still said to be changed when its session can't be started", async () => {
  await saved(await broken("insert", () => recoverAccount({ data: { email, code, password: NEW } })), "recoverAccount", NEW);
});

test("what fails before the password is saved is still a failure", async () => {
  assert.deepEqual(await changePassword({ data: { current: "wrong-one-42", password: NEW }, context }), { ok: false, error: "That isn't your current password" });
  await db.exec("create trigger stuck before update on users begin select raise(abort, 'secret'); end");
  try {
    await assert.rejects(changePassword({ data: { current: OLD, password: NEW }, context }));
    await assert.rejects(recoverAccount({ data: { email, code, password: NEW } }));
  } finally {
    await db.exec("drop trigger stuck");
  }
  ok(await signInWith(OLD));
});

test("signing in still fails when its session can't be started", async () => {
  jar.clear();
  await assert.rejects(broken("insert", () => signInWith(OLD)));
  assert.equal(jar.size, 0);
});

test("signing in fails when the password is changed just after it's checked", async () => {
  jar.clear();
  // giving the attempt back is the first thing done once the password is right
  await db.exec("create trigger changed before update on _cresslet_kv when new.key like 'rl:signin:%' begin update users set sessions_from = sessions_from + 1; end");
  try {
    assert.deepEqual(await signInWith(OLD), { ok: false, error: "Your account has just been changed. Sign in again." });
  } finally {
    await db.exec("drop trigger changed");
  }
  assert.equal(jar.size, 0);
  assert.equal((await kv.list("session")).length, 2, "only the one from signing up, and its second row");
});

test("a deleted account is still said to be deleted when its session can't be read any more", async () => {
  const [{ key }] = await kv.list("session:");
  // once the account goes, reading the session throws, because it isn't JSON
  await db.exec(`create trigger broken after delete on users begin insert into _cresslet_kv (key, value) values ('${key}', 'secret'); end`);
  try {
    ok(await deleteAccount({ data: { current: OLD }, context }));
    await assert.rejects(kv.get(key));
  } finally {
    await db.exec("drop trigger broken");
  }
  assert.equal(jar.size, 0);
  assert.deepEqual(await signInWith(OLD), { ok: false, error: "Wrong email or password" });
});

test("what fails before the account is deleted is still a failure, and leaves them signed in", async () => {
  assert.deepEqual(await deleteAccount({ data: { current: "wrong-one-42" }, context }), { ok: false, error: "That isn't your current password" });
  await db.exec("create trigger stuck before delete on users begin select raise(abort, 'secret'); end");
  try {
    await assert.rejects(deleteAccount({ data: { current: OLD }, context }));
  } finally {
    await db.exec("drop trigger stuck");
  }
  assert.equal((await currentUser())?.email, email);
});
