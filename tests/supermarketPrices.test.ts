import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// src files import each other without the .ts that Node wants
registerHooks({ resolve(name, context, next) { return next(/^\.\.?\/.*(?<!\.ts)$/.test(name) ? `${name}.ts` : name, context); } });
const { supermarketClient, SupermarketPricesError } = await import("../src/server/supermarketPrices.server.ts");

const KEY = "test-key";
const milk = {
  id: "tesco.com|name:milk/2l", store: "tesco.com", name: "Milk 2L", url: null, image: null, currency: "£",
  first_seen: null, last_seen: "2026-12-01T00:00:00Z", observed_at: "2026-12-01T00:00:00Z", price: 1.55,
  member_price: null, was_price: null, unit_price: "£0.78/l", offer: null,
};
const page = (products: unknown[], next_offset: number | null = null) => ({ products, total: products.length, next_offset });
const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });

/** A client that gets these replies in turn, and what it sent and waited. */
function mock(...replies: Response[]) {
  const sent: { url: URL; init: RequestInit }[] = [];
  const waits: number[] = [];
  const client = supermarketClient({
    key: KEY,
    fetch: async (url, init) => {
      sent.push({ url: new URL(url), init });
      const next = replies.shift();
      if (!next) throw new Error("Unexpected request");
      return next;
    },
    sleep: async (ms) => { waits.push(ms); },
  });
  return { client, sent, waits };
}
const failsWith = (status: number | null, message?: RegExp) => (e: unknown) => {
  assert.ok(e instanceof SupermarketPricesError);
  assert.equal(e.status, status);
  if (message) assert.match(e.message, message);
  assert.ok(!e.message.includes(KEY));
  return true;
};

test("stores: sends the key and returns the stores", async () => {
  const stores = [{ store: "tesco.com", products: 3, last_seen: null }];
  const { client, sent } = mock(reply(200, { stores }));
  assert.deepEqual(await client.stores(), stores);
  assert.equal(sent[0].url.href, "https://supermarket-prices.cresslet.dev/api/v1/stores");
  assert.equal(new Headers(sent[0].init.headers).get("Authorization"), `Bearer ${KEY}`);
  assert.ok(sent[0].init.signal);
});

test("products: sends only the filters given", async () => {
  const { client, sent } = mock(reply(200, page([milk])));
  assert.deepEqual(await client.products({ q: "semi milk", min_price: 0, on_offer: true, store: undefined }), page([milk]));
  assert.deepEqual(Object.fromEntries(sent[0].url.searchParams), { q: "semi milk", min_price: "0", on_offer: "true" });
});

test("products: odd values don't lose the rest", async () => {
  const { client } = mock(reply(200, page([null, { ...milk, price: "?" }, { ...milk, currency: 5, member_price: "1.20" }])));
  assert.deepEqual((await client.products()).products, [{ ...milk, currency: null, member_price: null }]);
});

test("product: encodes the id, and returns null when there isn't one", async () => {
  const { client, sent } = mock(reply(200, { product: milk, history: [milk] }), reply(404, { error: "Not found" }));
  const found = await client.product(milk.id);
  assert.deepEqual(found?.product, milk);
  assert.equal(found?.history[0].price, 1.55);
  assert.ok(sent[0].url.search.includes("tesco.com%7Cname%3Amilk%2F2l"));
  assert.equal(await client.product("nope"), null);
});

test("allProducts: goes through every page", async () => {
  const { client, sent } = mock(reply(200, page([milk], 200)), reply(200, page([{ ...milk, id: "b" }], 400)), reply(200, page([{ ...milk, id: "c" }])));
  const ids: string[] = [];
  for await (const p of client.allProducts({ q: "milk" })) ids.push(p.id);
  assert.deepEqual(ids, [milk.id, "b", "c"]);
  assert.deepEqual(sent.map((s) => s.url.searchParams.get("offset")), ["0", "200", "400"]);
  assert.ok(sent.every((s) => s.url.searchParams.get("q") === "milk"));
});

test("allProducts: stops if the next page isn't further on", async () => {
  const { client } = mock(reply(200, page([milk], 0)));
  await assert.rejects(async () => { for await (const _ of client.allProducts()); }, failsWith(null));
});

test("400: logs the service's reason and shows ours, without retrying", async (t) => {
  const { mock: log } = t.mock.method(console, "error", () => {});
  const { client, sent } = mock(reply(400, { error: "limit must be 1 to 200" }));
  await assert.rejects(client.products({ limit: 500 }), failsWith(400, /^The supermarket prices service answered with an error \(400\)\.$/));
  assert.match(String(log.calls[0].arguments[0]), /400: limit must be 1 to 200/);
  assert.equal(sent.length, 1);
});

test("401: asks for a new key, without retrying", async () => {
  const { client, sent } = mock(reply(401, { error: "Invalid key" }));
  await assert.rejects(client.stores(), failsWith(401, /new SUPERMARKET_PRICES_API_KEY/));
  assert.equal(sent.length, 1);
});

test("429: waits for Retry-After, then retries", async () => {
  const { client, waits } = mock(reply(429, { error: "Slow down" }, { "Retry-After": "7" }), reply(200, { stores: [] }));
  assert.deepEqual(await client.stores(), []);
  assert.deepEqual(waits, [7000]);
});

test("429: gives up, saying how long, when the wait is too long", async () => {
  const { client, sent, waits } = mock(reply(429, { error: "Slow down" }, { "Retry-After": "45" }));
  await assert.rejects(client.stores(), (e) => failsWith(429)(e) && (e as { retryAfter?: number }).retryAfter === 45);
  assert.equal(sent.length, 1);
  assert.deepEqual(waits, []);
});

test("500: retries with increasing delays, then gives up", async () => {
  const { client, sent, waits } = mock(...Array.from({ length: 4 }, () => reply(500, "oops")));
  await assert.rejects(client.stores(), failsWith(500));
  assert.equal(sent.length, 4);
  assert.deepEqual(waits, [500, 1000, 2000]);
});

test("a request that takes too long is stopped", async () => {
  const client = supermarketClient({
    key: KEY, timeout: 5,
    fetch: (_, init) => new Promise((_, reject) => {
      const hang = setTimeout(() => reject(new Error("never stopped")), 2000);
      init.signal!.addEventListener("abort", () => { clearTimeout(hang); reject(init.signal!.reason); });
    }),
  });
  const start = Date.now();
  await assert.rejects(client.stores(), failsWith(null, /Couldn't reach/));
  assert.ok(Date.now() - start < 1000);
});

test("an answer that isn't what we expect is an error", async () => {
  const { client } = mock(reply(200, "<html>"), reply(200, {}));
  await assert.rejects(client.stores(), failsWith(null, /can't read/));
  await assert.rejects(client.stores(), failsWith(null, /can't read/));
});
