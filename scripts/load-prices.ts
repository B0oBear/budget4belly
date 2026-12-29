// Copies every supermarket product into the app: npm run prices:load, or npm run prices:load -- http://localhost:3000
// Run it on your own computer. The live app can't fetch them itself, because the prices API turns it away.
import { readFileSync } from "node:fs";
import { appAddress, sendPrices } from "../src/lib/priceLoad.ts";
import { fromApi } from "../src/lib/shops.ts";
import { supermarketClient } from "../src/server/supermarketPrices.server.ts";

const app = appAddress(process.argv[2] ?? "https://budget4belly.cresslet.dev");
const saved = (name: string) => new RegExp(`^${name}=(.*)$`, "m").exec(readFileSync(new URL("../.env.cresslet", import.meta.url), "utf8"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2");
function secret(name: string) {
  const key = process.env[name] ?? saved(name);
  if (!key) throw new Error(`Put ${name} in .env.cresslet first`);
  return key;
}
/** Reads from the prices API, and nothing else. */
const apiKey = secret("SUPERMARKET_PRICES_API_KEY");
/** Lets us replace the app's products: the same as the app's own PRICE_LOAD_KEY secret. */
const loadKey = secret("PRICE_LOAD_KEY");
if (loadKey === apiKey) throw new Error("PRICE_LOAD_KEY must be a new random key, not the prices API's");

const list = [];
for await (const p of supermarketClient({ key: apiKey, maxWait: 120_000 }).allProducts()) {
  const ours = fromApi(p);
  if (ours) list.push(ours);
}
console.log(`Found ${list.length} products. Sending them to ${app}`);
const { products, matched } = await sendPrices(app, loadKey, list);
console.log(`Done. ${products} products are in, and ${matched} of them count as one of our items.`);
