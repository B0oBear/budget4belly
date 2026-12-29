import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { mock, test } from "node:test";
import { notFound, redirect } from "@tanstack/react-router";
import { DrizzleQueryError } from "drizzle-orm/errors";

// lib files import each other without the .ts that Node wants
registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { describe, hide, hiddenErrors, plainLogs } = await import("../src/lib/hideErrors.ts");
const { UserError, WENT_WRONG } = await import("../src/lib/userError.ts");

/** Runs it without writing to the console, and returns what it would have written too. */
function quietly<T>(fn: () => T) {
  const error = mock.method(console, "error", () => {});
  try {
    return { result: fn(), logged: error.mock.calls.map((c) => c.arguments.join(" ")).join("\n") };
  } finally {
    error.mock.restore();
  }
}
const caught = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (e) {
    return e as Error;
  }
  throw new Error("didn't throw");
};
const failedQuery = (cause: Error) => new DrizzleQueryError('insert into "users" ("email", "password_hash") values (?, ?)', ["ann@example.com", "pbkdf2$hash"], cause);

test("what's meant for people, and what the framework throws, isn't touched", () => {
  for (const e of [new UserError("Check the amount"), redirect({ to: "/login" }), notFound(), new Response("no")]) {
    const { result, logged } = quietly(() => hide(e, "x"));
    assert.equal(result, e);
    assert.equal(logged, "");
  }
});

test("anything else is swapped for a message that says nothing", () => {
  for (const e of [failedQuery(new Error("x")), new TypeError("secret"), "secret", { secret: 1 }, undefined]) {
    const { result, logged } = quietly(() => hide(e, "addExpense"));
    assert.ok(result instanceof UserError);
    assert.equal(result.message, WENT_WRONG);
    assert.equal(result.cause, undefined);
    assert.match(logged, /^addExpense: /);
    assert.doesNotMatch(logged, /secret/);
  }
});

test("the log has the SQL, what SQLite said and where, but no values", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("create table users (email text unique); insert into users values ('ann@example.com')");
  const said = describe(failedQuery(caught(() => db.prepare("insert into users values (?)").run("ann@example.com"))));
  assert.match(said, /^failed query, insert into "users" \("email", "password_hash"\) values \(\?, \?\)\n/);
  assert.match(said, /caused by Error, ERR_SQLITE_ERROR, \d+, UNIQUE constraint failed: users\.email\n/);
  assert.match(said, /at .*hideErrors\.test\.ts:\d+:\d+/);
  assert.doesNotMatch(said, /ann@|pbkdf2|params/);
});

test("the log says which migration or statement failed, and what the live app's SQLite says", () => {
  const first = (message: string) => describe(new Error(message)).split("\n")[0];
  assert.equal(first("migration 0000_init: batch statement 2: table `todos` already exists"), "Error, migration 0000_init: batch statement 2, table `todos` already exists");
  assert.equal(first("UNIQUE constraint failed: users.email: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_UNIQUE)"), "Error, UNIQUE constraint failed: users.email: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_UNIQUE)");
  for (const said of ["too many SQL variables: SQLITE_ERROR", "table users has no column named x", "duplicate column name: x", "disk I/O error", "binding error 502"]) assert.equal(first(said), `Error, ${said}`);
  assert.equal(first("batch statement 3: bad JSON path: 'secret': SQLITE_ERROR"), "Error, batch statement 3");
});

test("a value in SQLite's or anything else's message isn't logged, even one made to look like a stack", () => {
  const value = "my secret\n    at secret (secret.ts:1:1)";
  const db = new DatabaseSync(":memory:");
  const errors = [
    caught(() => db.prepare("select json_extract('{}', ?)").get(value)), caught(() => JSON.parse(value)), new Error(`UNIQUE constraint failed: ${value}`),
    new Error(value, { cause: new TypeError(value, { cause: value }) }), Object.assign(new Error(value), { code: value, name: value }),
  ];
  for (const e of errors) {
    const said = describe(failedQuery(e));
    assert.doesNotMatch(said, /secret/);
    assert.match(said, /caused by/);
  }
  // when the message has been changed since, there's no telling where it ends in the stack
  const changed = new Error(value);
  assert.ok(changed.stack);
  changed.message = "something else";
  assert.equal(describe(changed), "Error");
});

test("errors the framework logs itself have no messages either", () => {
  const said: unknown[][] = [];
  const to = { error: (...x: unknown[]) => { said.push(x); } };
  plainLogs(to);
  const info = { componentStack: "at Home" };
  to.error("Error in render:", new Error("secret"), info);
  for (const thrown of ["secret", { secret: 1 }]) to.error("Error in render:", thrown);
  to.error(new UserError(WENT_WRONG));
  assert.equal(said.length, 3);
  assert.equal(said[0][2], info);
  assert.deepEqual([said[1][1], said[2][1]], ["a thrown string", "a thrown object"]);
  assert.equal(said[0][0], "Error in render:");
  assert.match(String(said[0][1]), /^Error\n    at /);
  assert.doesNotMatch(String(said[0][1]), /secret/);
});

test("a cause that goes round in circles ends", () => {
  const e = new Error("a");
  e.cause = e;
  assert.ok(describe(e).split("caused by").length < 10);
});

test("errors written into a page are checked too", () => {
  assert.equal(hiddenErrors.test(new UserError("Check the amount")), false);
  assert.equal(hiddenErrors.test(failedQuery(new Error("x"))), true);
  assert.equal(quietly(() => hiddenErrors.toSerializable(failedQuery(new Error("x")))).result, WENT_WRONG);
});

// A plain Error written for people would reach them as "Something went wrong", so there can't be any: `throw new UserError(…)`
test("every error we throw says who it's for", () => {
  /** Thrown to code that catches it, or only by a script. */
  const NOT_FOR_PEOPLE: Record<string, number> = { "src/lib/xlsx.ts": 1, "src/lib/priceLoad.ts": 3, "src/lib/hideErrors.ts": 1 };
  const found: Record<string, number> = {};
  for (const file of globSync("src/**/*.{ts,tsx}").sort()) {
    const code = readFileSync(file, "utf8");
    const plain = code.match(/\b(?:Type|Range|Syntax|Reference|Aggregate)?Error\(/g)?.length ?? 0;
    if (plain) found[file] = plain;
    for (const [, thrown] of code.matchAll(/\bthrow (?!away )([^;\n]+)/g)) {
      if (!plain) assert.match(thrown, /^(?:new (?:UserError|SupermarketPricesError)\(|badAnswer\(\)|redirect\(|notFound\(|hide\(|e$|kind \? new UserError\()/, `${file} throws ${thrown}`);
    }
  }
  assert.deepEqual(found, NOT_FOR_PEOPLE);
});
