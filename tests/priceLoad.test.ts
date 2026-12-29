import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { appAddress, readUpTo, sendPrices } from "../src/lib/priceLoad.ts";

test("only sends prices to https or this computer", () => {
  assert.equal(appAddress("https://app.example/"), "https://app.example");
  assert.equal(appAddress("https://app.example/under/"), "https://app.example/under");
  for (const ok of ["http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000"]) assert.equal(appAddress(`${ok}/`), ok);
  for (const bad of ["http://app.example", "HTTP://app.example", "http://localhost.app.example", "http://localhost@app.example", "http://192.168.0.2:3000", "ftp://localhost", "localhost:3000", "app.example", ""]) {
    assert.throws(() => appAddress(bad), /https:\/\/ address/, bad);
  }
});

test("refuses a bad address before sending anything", async (t) => {
  const sent = t.mock.method(globalThis, "fetch", async () => new Response("{}"));
  await assert.rejects(sendPrices("http://app.example", "made-up", []), /https:\/\/ address/);
  assert.equal(sent.mock.callCount(), 0);
});

test("doesn't follow a redirect with the key", async (t) => {
  const seen: string[] = [];
  const server = createServer((req, res) => {
    seen.push(req.url!);
    res.writeHead(307, { Location: "/elsewhere" }).end();
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((done) => server.once("listening", done));
  await assert.rejects(sendPrices(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, "made-up", []), /sent us on to \/elsewhere/);
  assert.deepEqual(seen, ["/api/products"]);
});

/** A request sent in 4-byte pieces, and how many were read. */
function pieces(count: number, headers: Record<string, string> = {}) {
  let read = 0;
  const body = new ReadableStream({
    pull(c) {
      if (read === count) return c.close();
      read++;
      c.enqueue(new TextEncoder().encode("a£b"));
    },
  }, { highWaterMark: 0 });
  return { request: new Request("https://app.example", { method: "POST", body, headers, duplex: "half" } as RequestInit), read: () => read };
}
test("reads a request up to the limit", async () => {
  assert.equal(await readUpTo(pieces(3).request, 12), "a£ba£ba£b");
  assert.equal(await readUpTo(new Request("https://app.example", { method: "POST" }), 12), "");
});
test("doesn't read a request that says it's too big", async () => {
  const big = pieces(100, { "Content-Length": "400" });
  assert.equal(await readUpTo(big.request, 12), null);
  assert.equal(big.read(), 0);
});
test("stops at the limit when the size is missing or wrong", async () => {
  for (const headers of [{}, { "Content-Length": "4" }, { "Content-Length": "lots" }]) {
    const big = pieces(100, headers as Record<string, string>);
    assert.equal(await readUpTo(big.request, 12), null);
    assert.ok(big.read() <= 5, `read ${big.read()}`);
  }
});
