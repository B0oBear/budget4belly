import assert from "node:assert/strict";
import { test } from "node:test";
import { secured } from "../src/lib/headers.ts";

const live = { https: true, framed: false };

test("every answer gets the headers, whatever it is", () => {
  for (const res of [new Response("page"), Response.json({ ok: true }), new Response("Forbidden", { status: 403 }), new Response(null, { status: 204 }), Response.redirect("https://app.test/login", 307)]) {
    const { status, headers } = secured(res, live);
    assert.equal(status, res.status);
    assert.equal(headers.get("location"), res.headers.get("location"));
    assert.equal(headers.get("content-security-policy"), "base-uri 'self'; object-src 'none'; frame-ancestors 'none'");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("referrer-policy"), "same-origin");
    assert.equal(headers.get("cache-control"), "private, no-store");
    // no includeSubDomains or preload: the domain is shared
    assert.equal(headers.get("strict-transport-security"), "max-age=31536000");
  }
});

test("a looser Cache-Control is replaced, and cookies and the body are kept", async () => {
  const res = new Response("page", { headers: [["cache-control", "public, max-age=60"], ["set-cookie", "a=1"], ["set-cookie", "b=2"]] });
  const out = secured(res, live);
  assert.equal(out.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(out.headers.getSetCookie(), ["a=1", "b=2"]);
  assert.equal(await out.text(), "page");
});

test("no HSTS over http, and only the preview may be framed", () => {
  const { headers } = secured(new Response(), { https: false, framed: true });
  assert.equal(headers.get("strict-transport-security"), null);
  assert.equal(headers.get("content-security-policy"), "base-uri 'self'; object-src 'none'");
});
