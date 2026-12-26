// Copies every supermarket product into the app: npm run prices:load, or npm run prices:load -- http://localhost:3000
// Run it on your own computer. The live app can't fetch them itself, because the prices API turns it away.
import { readFileSync } from "node:fs";
import { fromApi } from "../src/lib/shops.ts";
import { supermarketClient } from "../src/server/supermarketPrices.server.ts";

const app = (process.argv[2] ?? "https://budget4belly.cresslet.dev").replace(/\/$/, "");
const saved = () => /^SUPERMARKET_PRICES_API_KEY=(.*)$/m.exec(readFileSync(new URL("../.env.cresslet", import.meta.url), "utf8"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2");
const key = process.env.SUPERMARKET_PRICES_API_KEY ?? saved();
if (!key) throw new Error("Put SUPERMARKET_PRICES_API_KEY in .env.cresslet first");

const list = [];
for await (const p of supermarketClient({ key, maxWait: 120_000 }).allProducts()) {
  const ours = fromApi(p);
  if (ours) list.push(ours);
}
console.log(`Found ${list.length} products. Sending them to ${app}`);
const res = await fetch(`${app}/api/products`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(list) });
const answer = await res.text();
if (!res.ok) throw new Error(`${app} answered ${res.status}: ${answer.slice(0, 300)}`);
const { products, matched } = JSON.parse(answer);
console.log(`Done. ${products} products are in, and ${matched} of them count as one of our items.`);
