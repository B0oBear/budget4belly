import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { ACCOUNT, CAREFUL, clientOf, type Incr, perClient, take, takeGuess, takeOne } from "../src/lib/rateLimit.ts";

// a window ending in the middle of a test would let more through
mock.timers.enable({ apis: ["Date"], now: 0 });

/** Counts like `kv.incr`: the ttl starts with the counter, and one that has ended counts as 0. */
const counters = () => {
  const kv = new Map<string, { n: number; ends: number }>();
  const incr: Incr = async (key, by, { ttl }) => {
    const old = kv.get(key);
    const now = old && old.ends > Date.now() ? { ...old, n: old.n + by } : { n: by, ends: Date.now() + ttl * 1000 };
    kv.set(key, now);
    return now.n;
  };
  return { kv, incr };
};
const id = (ip: string) => clientOf(ip).id;
const guess = async (incr: Incr, account: string, ip: string) => (await takeGuess(incr, "signin", account, clientOf(ip))).over === null;

test("counts IPv6 by its /64, however it's written", () => {
  assert.equal(id("2001:db8:1:2::1"), "2001:db8:1:2::/64");
  assert.equal(id("2001:0DB8:0001:0002:ffff:ffff:ffff:ffff"), "2001:db8:1:2::/64");
  assert.equal(id(" 2001:db8:1:2:3:4:192.0.2.1 "), "2001:db8:1:2::/64");
  assert.equal(id("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(id("2001::5:6:7:8:9"), "2001:0:0:5::/64");
  assert.equal(id("::1"), "0:0:0:0::/64");
  assert.notEqual(id("2001:db8:1:2::1"), id("2001:db8:1:3::1"));
  assert.equal(clientOf("2001:db8:1:2::1").network, clientOf("2001:db8:1:3::1").network);
});
test("counts IPv4 by address, also when it's written as IPv6", () => {
  assert.equal(id("192.0.2.1"), "192.0.2.1");
  assert.equal(id("::ffff:192.0.2.1"), "192.0.2.1");
  assert.equal(id("0:0:0:0:0:FFFF:C000:0201"), "192.0.2.1");
});
test("anything else is a client it doesn't know, and those share a bigger limit", () => {
  for (const bad of [null, undefined, "", "local", "192.0.2.256", "192.0.2.1, 192.0.2.2", "1::2::3", "2001:db8", "::1]/x", "fe80::1%en0"]) {
    assert.deepEqual(clientOf(bad), { id: "unknown", network: "unknown", known: false }, String(bad));
  }
  assert.equal(perClient("x", clientOf(null), 10, 60).max, 100);
});
test("attempts made at once can't pass the limit, and other clients have their own", async () => {
  const { incr } = counters();
  const limits = [perClient("x", clientOf("192.0.2.1"), 10, 60)];
  const all = await Promise.all(Array.from({ length: 40 }, () => take(incr, limits)));
  assert.equal(all.filter((t) => !t.over).length, 10);
  assert.equal((await take(incr, [perClient("x", clientOf("192.0.2.2"), 10, 60)])).over, null);
});
test("attempts refused while others are being made don't use up the limit once those are given back", async () => {
  const { incr } = counters();
  const limit = perClient("signup:taken", clientOf("192.0.2.1"), 3, 3600);
  const all = await Promise.all(Array.from({ length: 6 }, () => takeOne(incr, limit)));
  assert.equal(all.filter((t) => !t.over).length, 3);
  for (const t of all) if (!t.over) await t.refund();
  for (let i = 0; i < 3; i++) assert.equal((await takeOne(incr, limit)).over, null);
  for (let i = 0; i < 3; i++) assert.notEqual((await takeOne(incr, limit)).over, null);
});
test("right passwords don't use up any limit", async () => {
  const { kv, incr } = counters();
  for (let i = 0; i < 200; i++) {
    const t = await takeGuess(incr, "signin", "me", clientOf("192.0.2.1"));
    assert.equal(t.over, null);
    await t.refund();
  }
  assert.deepEqual([...new Set([...kv.values()].map((c) => c.n))], [0]);
});
test("a refund from a window that has ended doesn't add to the next one", async () => {
  mock.timers.setTime(599_000);
  const { incr } = counters();
  const slow = await takeGuess(incr, "signin", "me", clientOf("192.0.2.1"));
  mock.timers.setTime(1_200_000);
  await slow.refund();
  for (let i = 0; i < 10; i++) assert.equal(await guess(incr, "me", "192.0.2.1"), true);
  assert.equal(await guess(incr, "me", "192.0.2.1"), false);
});
test("one client gets 10 guesses at an account and 30 in all, and uses up nobody else's", async () => {
  const { incr } = counters();
  let allowed = 0;
  for (const account of ["a", "b", "c", "d"]) for (let i = 0; i < 20; i++) if (await guess(incr, account, "192.0.2.1")) allowed++;
  assert.equal(allowed, 30);
  assert.equal(await guess(incr, "a", "192.0.2.2"), true);
});
test("many clients guessing at one account are slowed, but its owner still gets in from elsewhere", async () => {
  const { incr } = counters();
  let allowed = 0;
  // every /64 of a /48
  for (let net = 0; net < 500; net++) for (let i = 0; i < 10; i++) if (await guess(incr, "victim", `2001:db8:1:${net.toString(16)}::1`)) allowed++;
  assert.equal(allowed, ACCOUNT + CAREFUL);
  const owner = await takeGuess(incr, "signin", "victim", clientOf("192.0.2.1"));
  assert.equal(owner.over, null);
  await owner.refund();
  for (let i = 0; i < CAREFUL; i++) assert.equal(await guess(incr, "victim", "192.0.2.1"), true);
  assert.equal(await guess(incr, "victim", "192.0.2.1"), false);
  assert.equal(await guess(incr, "someone else", "192.0.2.1"), true);
});
