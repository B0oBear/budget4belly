import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { Change, SavedList } from "../src/lib/offline.ts";

registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { addChange, applyChanges, dropOld, isOffline, keepList, tickExtra } = await import("../src/lib/offline.ts");

const list = (x: Partial<SavedList> = {}): SavedList => ({
  week: "2026-12-28", marks: { rice: "have" }, extras: [{ id: 7, title: "Foil", done: false, at: 100 }], items: [], currency: "GBP", checkLabels: false, savedAt: 0, ...x,
});

test("the last change to an item is the one that counts", () => {
  let changes: Change[] = addChange([], 1, { kind: "mark", week: "2026-12-28", item: "onion", state: "bought" }, "a");
  changes = addChange(changes, 1, { kind: "mark", week: "2026-12-28", item: "rice", state: null }, "b");
  changes = addChange(changes, 1, { kind: "mark", week: "2026-12-28", item: "onion", state: null }, "c");
  assert.deepEqual(changes.map((c) => c.key), ["c", "b"]);
  assert.deepEqual(applyChanges(list(), changes).marks, {});
});

test("marks only change their own week, extras change on every list", () => {
  const changes: Change[] = [
    { kind: "mark", week: "2027-01-04", item: "onion", state: "bought", userId: 1, key: "a", madeAt: 0 },
    { kind: "done", id: 7, done: true, userId: 1, key: "b", madeAt: 0 },
  ];
  const after = applyChanges(list(), changes);
  assert.deepEqual(after.marks, { rice: "have" });
  assert.equal(after.extras[0].done, true);
});

test("an extra added offline can be ticked before it's sent, and shows once after", () => {
  let changes = addChange([], 1, { kind: "add", title: "Soap", done: false, at: 200 }, "a");
  const soap = applyChanges(list(), changes).extras[1];
  assert.ok(soap.id < 0);
  changes = addChange(changes, 1, tickExtra(soap, true), "b");
  assert.equal(changes.length, 1);
  // the server has it now, but the change hasn't been dropped yet
  const sent = list({ extras: [{ id: 8, title: "Soap", done: false, at: 200 }] });
  assert.deepEqual(applyChanges(sent, changes).extras, [{ id: 8, title: "Soap", done: true, at: 200 }]);
});

test("applying the same changes twice does nothing more", () => {
  const changes: Change[] = [{ kind: "add", title: "Soap", done: true, at: 200, userId: 1, key: "a", madeAt: 0 }, { kind: "mark", week: "2026-12-28", item: "onion", state: "bought", userId: 1, key: "b", madeAt: 0 }];
  const once = applyChanges(list(), changes);
  assert.deepEqual(applyChanges(once, changes), once);
});

test("keeps three weeks, the latest first, all with the latest extras", () => {
  let lists: SavedList[] = [];
  for (const week of ["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04", "2026-12-28"]) lists = keepList(lists, list({ week }));
  assert.deepEqual(lists.map((l) => l.week), ["2026-12-28", "2027-01-04", "2026-12-21"]);
  lists = keepList(lists, list({ week: "2027-01-04", extras: [] }));
  assert.ok(lists.every((l) => l.extras.length === 0));
});

test("tells no internet from an error", () => {
  for (const m of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."]) assert.ok(isOffline(new TypeError(m)), m);
  assert.ok(isOffline(new DOMException("slow", "TimeoutError")));
  assert.ok(!isOffline(new TypeError("Failed to fetch dynamically imported module: /assets/a.js")));
  assert.ok(!isOffline(new Error("Sign in first")));
  assert.ok(!isOffline(new TypeError("x is undefined")));
});

test("lists go after 30 days and unsent changes after 60, and older changes without a date start counting now", () => {
  const day = 86_400_000, now = 1000 * day;
  const add = (key: string, madeAt?: number) => ({ kind: "add", title: key, done: false, at: 1, userId: 1, key, madeAt }) as Change;
  const after = dropOld({
    lists: [list({ week: "new", savedAt: now - 29 * day }), list({ week: "old", savedAt: now - 30 * day })],
    // a session that has just run out mustn't take them with it
    changes: [add("kept", now - 59 * day), add("old", now - 60 * day), add("undated")],
  }, now);
  assert.deepEqual(after.lists.map((l) => l.week), ["new"]);
  assert.deepEqual(after.changes.map((c) => [c.key, c.madeAt]), [["kept", now - 59 * day], ["undated", now]]);
  assert.equal(dropOld(after, now), after);
});
