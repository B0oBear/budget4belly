import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionCookie } from "../src/lib/sessionCookie.ts";

const http = new URL("http://budget.test/login");
const https = new URL("https://budget.test/login");

test("the live app uses a __Host- cookie that browsers accept, though its requests say http", () => {
  for (const request of [http, https]) {
    const { name, options } = sessionCookie({ url: "https://budget.test", deployId: "dep_1" }, request);
    assert.equal(name, "__Host-sid");
    // no domain, or browsers refuse it
    assert.deepEqual(options, { httpOnly: true, sameSite: "lax", secure: true, path: "/" });
  }
});

test("development and Studio's preview keep sid, secure only when the request is", () => {
  for (const url of ["http://localhost:3000", "https://preview.test"]) {
    assert.equal(sessionCookie({ url, deployId: "dev" }, http).name, "sid");
    assert.equal(sessionCookie({ url, deployId: "dev" }, http).options.secure, false);
    assert.equal(sessionCookie({ url, deployId: "dev" }, https).options.secure, true);
  }
});

test("a deployed app on http can still sign in", () => {
  const { name, options } = sessionCookie({ url: "http://budget.test", deployId: "dep_1" }, http);
  assert.equal(name, "sid");
  assert.equal(options.secure, false);
});
