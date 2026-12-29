import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionCounts } from "../src/lib/session.ts";

test("a session ends when the password changes, even if it was started after the change with the old one", () => {
  assert.equal(sessionCounts({ userId: 1, from: 0, at: 500 }, 0), true);
  assert.equal(sessionCounts({ userId: 1, from: 0, at: 500 }, 400), false);
  assert.equal(sessionCounts({ userId: 1, from: 400, at: 399 }, 400), true);
});

test("sessions from before `from` go by when they were started", () => {
  assert.equal(sessionCounts({ userId: 1, at: 500 }, 400), true);
  assert.equal(sessionCounts({ userId: 1, at: 300 }, 400), false);
  assert.equal(sessionCounts({ userId: 1 }, 0), true);
  assert.equal(sessionCounts({ userId: 1 }, 400), false);
});
