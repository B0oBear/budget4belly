// Changes one person couldn't send must never reach the account of whoever uses the device next.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

// stands in for the server: `cookie` is who's signed in
type Sent = { userId: number; title?: string; item?: string; done?: boolean };
const server = { cookie: null as number | null, online: true, saved: [] as Sent[], /** how many changes until it says they're too fast */ room: Infinity, tooFast: "", asked: 0 };
Object.assign(globalThis, { server });
const stub = (code: string) => `data:text/javascript,${encodeURIComponent(code)}`;
const SEND = `async ({ data }) => {
  if (!server.online) throw new TypeError("Failed to fetch");
  if (server.cookie !== data.userId) throw new Error("Sign in first");
  server.asked++;
  if (server.saved.length >= server.room) throw new Error(server.tooFast);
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
  Object.assign(server, { cookie: null, online: true, saved: [], room: Infinity, asked: 0 });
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

const DAY = 86_400_000;
const list = (savedAt: number) => ({ week: "2026-12-28", marks: {}, extras: [], items: [], currency: "GBP", checkLabels: false, savedAt });
const soap = (userId: number, madeAt?: number) => ({ kind: "add", title: "Soap", done: false, at: 100, userId, key: `soap${userId}`, madeAt });
const keep = (lists: object[], changes: object[]) => store.set("shopping-offline-2", JSON.stringify({ userId: A, lists, changes }));

test("/offline: the lists go when the server says nobody is signed in or someone else is, and never when it can't say", async (t) => {
  const page = async (answer: () => Response | Promise<Response>, savedAt = Date.now() - DAY) => {
    keep([list(savedAt)], [soap(A, Date.now())]);
    const p = await open();
    t.mock.method(globalThis, "fetch", async () => answer());
    const who = await p.askWho();
    // their unsent changes always stay
    assert.equal(saved().changes.length, 1);
    return { who, lists: saved().lists.length, userId: saved().userId };
  };
  assert.deepEqual(await page(() => Response.json({ userId: null })), { who: { userId: null }, lists: 0, userId: A });
  assert.deepEqual(await page(() => Response.json({ userId: B })), { who: { userId: B }, lists: 0, userId: B });
  assert.deepEqual(await page(() => Response.json({ userId: A })), { who: { userId: A }, lists: 1, userId: A });

  const unclear: (() => Response | Promise<Response>)[] = [
    () => Promise.reject(new TypeError("Failed to fetch")),
    () => Promise.reject(new DOMException("", "TimeoutError")),
    () => Response.json({ userId: null }, { status: 500 }),
    () => Response.json({ userId: null }, { status: 401 }),
    () => new Response("<h1>Sign in to the wifi</h1>"),
    () => Response.json({}),
    () => Response.json(null),
  ];
  for (const answer of unclear) assert.deepEqual(await page(answer), { who: null, lists: 1, userId: A });
  // saved when the device's clock was wrong
  assert.equal((await page(() => Response.json({ userId: null }), Date.now() + DAY)).lists, 0);
});

test("/offline: what another tab saves while it waits for an answer isn't lost", async (t) => {
  // one saved while the device's clock was ahead doesn't hide a newer one
  for (const [now, savedAt] of [[B, -DAY], [null, -DAY], [B, DAY]] as const) {
    const first = { ...list(Date.now() + savedAt), week: "2026-12-21" };
    keep([first], [soap(A, Date.now())]);
    const p = await open();
    let asked = 0;
    t.mock.method(globalThis, "fetch", async () => {
      if (asked++) return Response.json({ userId: now });
      // B signs in there, saves a list and adds something, and this tab hasn't heard yet
      store.set("shopping-offline-2", JSON.stringify({ userId: B, lists: savedAt > 0 ? [list(Date.now()), first] : [list(Date.now())], changes: [soap(A, Date.now()), soap(B, Date.now())] }));
      return Response.json({ userId: null });
    });
    assert.deepEqual(await p.askWho(), { userId: now });
    assert.equal(asked, 2);
    // it's only kept if they're still signed in
    assert.equal(saved().lists.length, now === B ? (savedAt > 0 ? 2 : 1) : 0);
    assert.deepEqual(saved().changes.map((c: { userId: number }) => c.userId), [A, B]);
  }
});

test("opening the app deletes what's too old without the server, whoever's it is", async () => {
  server.online = false;
  keep([list(Date.now() - 31 * DAY)], [soap(A, Date.now() - 61 * DAY), soap(B, Date.now() - 31 * DAY), soap(3)]);
  (await open()).own(A);
  assert.deepEqual(saved().lists, []);
  assert.deepEqual(saved().changes.map((c: { userId: number }) => c.userId), [B, 3]);
  assert.ok(saved().changes[1].madeAt > Date.now() - DAY);
});

test("signing out takes the lists, and only that person's changes if they're discarded", async () => {
  for (const discard of [false, true]) {
    keep([list(Date.now())], [soap(A, Date.now()), soap(B, Date.now())]);
    (await open()).leave(A, discard);
    assert.deepEqual(saved().lists, []);
    assert.deepEqual(saved().changes.map((c: { userId: number }) => c.userId), discard ? [B] : [A, B]);
    // B has signed in in another tab since
    const page = await open();
    page.own(A);
    store.set("shopping-offline-2", JSON.stringify({ userId: B, lists: [list(Date.now())], changes: [soap(B, Date.now())] }));
    page.leave(A, discard);
    assert.deepEqual([saved().userId, saved().lists.length, saved().changes.length], [B, 1, 1]);
  }
});

test("a change that couldn't be sent doesn't come back after another tab discards it", async () => {
  const page = await open();
  page.own(A);
  page.change(A, { kind: "add", title: "Soap", done: false, at: 100 });
  server.online = false;
  const sending = page.sync(A);
  // it signs out there while this one is still trying, and this tab hasn't heard yet
  keep([], []);
  await sending;
  assert.deepEqual(saved().changes, []);
});

test("/offline: a slow answer from before they signed in again doesn't clear the list", async (t) => {
  keep([list(Date.now() - DAY)], []);
  const page = await open();
  const answers: ((r: Response) => void)[] = [];
  t.mock.method(globalThis, "fetch", () => new Promise<Response>((done) => answers.push(done)));
  const first = page.askWho(), second = page.askWho();
  answers[1](Response.json({ userId: A }));
  assert.deepEqual(await second, { userId: A });
  answers[0](Response.json({ userId: null }));
  assert.equal(await first, undefined);
  assert.equal(JSON.parse(store.get("shopping-offline-2")!).lists.length, 1);
});

test("what another tab does while sent changes are being reloaded isn't undone", async () => {
  const page = await open();
  page.own(A);
  page.change(A, { kind: "add", title: "Soap", done: false, at: 100 });
  server.cookie = A;
  await page.sync(A, async () => keep([], [soap(B, Date.now())]));
  assert.deepEqual(saved().changes.map((c: { userId: number }) => c.userId), [B]);
});

test("told they're too fast, it keeps the rest and stops until the next try", async () => {
  server.tooFast = (await import("../src/lib/limits.ts")).TOO_FAST;
  const page = await open();
  server.cookie = A;
  page.own(A);
  for (let at = 1; at <= 10; at++) page.change(A, { kind: "add", title: `Extra ${at}`, done: false, at });
  server.room = 4;
  await page.sync(A);
  assert.deepEqual([server.asked, server.saved.length, saved().changes.length], [5, 4, 6]);
  server.room = Infinity;
  await page.sync(A);
  assert.deepEqual([server.saved.length, saved().changes.length], [10, 0]);
});

test("changes waiting for a deleted account go once the server says it's gone, and only then", async (t) => {
  const answers: [() => Response | Promise<Response>, number[]][] = [
    [() => Response.json({ userId: null, gone: [A, B] }), [3]],
    [() => Response.json({ userId: null, gone: [] }), [A, 3]],
    [() => Response.json({ gone: [A] }, { status: 500 }), [A, 3]],
    [() => Promise.reject(new TypeError("Failed to fetch")), [A, 3]],
    [() => new Response("<h1>Sign in to the wifi</h1>"), [A, 3]],
  ];
  for (const [answer, left] of answers) {
    keep([list(Date.now())], [soap(A, Date.now()), soap(3, Date.now())]);
    const p = await open();
    const asked: string[] = [];
    t.mock.method(globalThis, "fetch", async (url: string) => { asked.push(url); return answer(); });
    // 3 is signed in, so there's nothing to ask about them
    await p.dropGone(3);
    assert.deepEqual(asked, ["/api/session?ids=1"]);
    assert.deepEqual(saved().changes.map((c: { userId: number }) => c.userId), left);
  }
});
