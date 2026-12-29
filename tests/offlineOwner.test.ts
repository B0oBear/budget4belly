// Changes one person couldn't send must never reach the account of whoever uses the device next.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

// stands in for the server: `cookie` is who's signed in
type Sent = { userId: number; title?: string; item?: string; done?: boolean };
const server = { cookie: null as number | null, online: true, saved: [] as Sent[] };
Object.assign(globalThis, { server });
const stub = (code: string) => `data:text/javascript,${encodeURIComponent(code)}`;
const SEND = `async ({ data }) => {
  if (!server.online) throw new TypeError("Failed to fetch");
  if (server.cookie !== data.userId) throw new Error("Sign in first");
  server.saved.push(data);
}`;
const authImports = /import \{ (.*) \} from "\.\/auth\.server"/.exec(readFileSync(new URL("../src/server/auth.ts", import.meta.url), "utf8"))![1].split(", ").filter((name) => name !== "UserError");
const STUBS: Record<string, string> = {
  "../server/planner": stub(`export const markItem = ${SEND}`),
  "../server/todos": stub(`export const addTodo = ${SEND}; export const toggleTodo = ${SEND}`),
  "./load": stub("export const plannedWeek = () => {}"),
  "./auth.server": stub(`export class UserError extends Error {}; const no = () => {}; export { ${authImports.map((name) => `no as ${name}`).join()} }`),
  "./db.server": stub("export const orm = {}"),
};
registerHooks({
  resolve(name, context, next) {
    if (STUBS[name]) return { url: STUBS[name], shortCircuit: true };
    return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) && !context.parentURL?.includes("node_modules") ? `${name}.ts` : name, context);
  },
});

const store = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
const saved = () => JSON.parse(store.get("shopping-offline-2")!);
const A = 1, B = 2;

let n = 0;
/** The page, opened afresh. */
const open = () => import(`../src/lib/offlineStore.ts?${n++}`) as Promise<typeof import("../src/lib/offlineStore.ts")>;
beforeEach(() => {
  store.clear();
  Object.assign(server, { cookie: null, online: true, saved: [] });
});

test("A signs out with changes waiting, then B signs up: B gets none of them, and A still does", async () => {
  const page = await open();
  server.cookie = A;
  server.online = false;
  page.own(A);
  page.change(A, { kind: "add", title: "Soap", done: false, at: 100 });
  page.change(A, { kind: "mark", week: "2026-12-28", item: "onion", state: "bought" });
  await page.sync(A);
  server.online = true;

  // signed up, but the page still thinks nobody is signed in
  server.cookie = B;
  await page.sync(null);
  // and /offline goes by whose list was saved
  await page.sync(A);
  assert.deepEqual(server.saved, []);

  page.own(B);
  page.change(B, { kind: "mark", week: "2026-12-28", item: "onion", state: "have" });
  await page.sync(B);
  assert.deepEqual(server.saved.map((c) => [c.userId, c.item]), [[B, "onion"]]);

  server.cookie = A;
  page.own(A);
  await page.sync(A);
  assert.deepEqual(server.saved.slice(1).map((c) => [c.userId, c.title ?? c.item]), [[A, "Soap"], [A, "onion"]]);
  assert.deepEqual(saved().changes, []);
});

test("a tab still open as A doesn't tick things for B", async () => {
  const page = await open();
  server.cookie = B;
  page.own(B);
  page.change(A, { kind: "add", title: "Soap", done: false, at: 100 });
  await page.sync(B);
  await page.sync(A);
  assert.deepEqual(server.saved, []);
});

test("changes saved before each said whose it was go to whoever the list belonged to, or nobody", async () => {
  const old = (userId: number | null) => store.set("shopping-offline", JSON.stringify({ userId, lists: [], changes: [{ kind: "add", title: "Soap", done: false, at: 100, key: "a" }] }));
  server.cookie = B;
  for (const userId of [A, null]) {
    old(userId);
    const page = await open();
    page.own(B);
    await page.sync(B);
    assert.deepEqual(server.saved, []);
  }
  old(A);
  server.cookie = A;
  await (await open()).sync(A);
  assert.deepEqual(server.saved.map((c) => [c.userId, c.title]), [[A, "Soap"]]);
});

test("a page from before this, still open as A, can't add to B's changes", async () => {
  const oldPage = (changes: object[]) => store.set("shopping-offline", JSON.stringify({ userId: JSON.parse(store.get("shopping-offline")!).userId, lists: [], changes }));
  store.set("shopping-offline", JSON.stringify({ userId: A, lists: [], changes: [] }));
  server.cookie = B;
  let page = await open();
  page.own(B);
  oldPage([{ kind: "add", title: "Soap", done: false, at: 100, key: "a" }]);
  page = await open();
  await page.sync(B);
  // the old page hasn't noticed they were moved, and saves them again with another
  oldPage([{ kind: "add", title: "Soap", done: false, at: 100, key: "a" }, { kind: "add", title: "Foil", done: false, at: 200, key: "b" }]);
  page = await open();
  await page.sync(B);
  assert.deepEqual(server.saved, []);
  // ticked there again after it was moved: only the last one counts
  oldPage([{ kind: "add", title: "Foil", done: true, at: 200, key: "c" }]);
  page = await open();

  server.cookie = A;
  page.own(A);
  await page.sync(A);
  assert.deepEqual(server.saved.map((c) => [c.userId, c.title, c.done]), [[A, "Soap", false], [A, "Foil", true]]);
});

test("the server refuses a change that's someone else's, or doesn't say whose it is", async (t) => {
  const { authedAs } = await import("../src/server/auth.ts");
  const run = (data: unknown) => (authedAs.options.server as unknown as (o: object) => Promise<string>)({ data, context: { user: { id: B } }, next: async () => "saved" });
  assert.equal(await run({ userId: B }), "saved");
  await assert.rejects(run({ userId: A }), /Sign in first/);
  await assert.rejects(run({ userId: String(B) }), /Sign in first/);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const data of [{}, undefined]) {
    const refused = assert.rejects(run(data), /out of date/);
    t.mock.timers.tick(5000);
    await refused;
  }
});
