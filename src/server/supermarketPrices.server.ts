// Client for the Supermarket Prices API: products and price history scraped from UK supermarkets now and then, so show
// `observed_at` wherever freshness matters. The key is the SUPERMARKET_PRICES_API_KEY secret (`.env.cresslet` locally).
// Names, offers and currencies are sometimes wrong at the source: treat them as text to show, nothing more.
import { secrets } from "cresslet";
import { UserError } from "../lib/userError";

const BASE = "https://supermarket-prices.cresslet.dev/api/v1";

export type Price = {
  /** ISO 8601, UTC */
  observed_at: string;
  /** Shelf price in pounds (ours are in pence). */
  price: number;
  /** Loyalty-card price. Sometimes it's only in the `offer` text and this is null. */
  member_price: number | null;
  was_price: number | null;
  /** Text to show, like "£4.94/kg" */
  unit_price: string | null;
  /** Text to show, like "Any 2 for £5" */
  offer: string | null;
};
export type Product = Price & {
  /** Store it, don't parse it. The same item in two stores has two unrelated ids. */
  id: string;
  store: string;
  name: string;
  url: string | null;
  image: string | null;
  currency: string | null;
  first_seen: string | null;
  last_seen: string | null;
};
export type Store = { store: string; products: number; last_seen: string | null };
export type ProductQuery = {
  /** Words that must all be in the name, 10 at most */
  q?: string;
  /** Exact id from `stores()`, like tesco.com */
  store?: string;
  min_price?: number;
  max_price?: number;
  on_offer?: true;
  /** ISO 8601: products last seen at or after it */
  updated_since?: string;
  sort?: "name" | "price" | "-price" | "-last_seen";
  /** 1 to 200, 50 if left out */
  limit?: number;
  offset?: number;
};
export type ProductPage = { products: Product[]; total: number; next_offset: number | null };

/** Only the owner sees these, on `/prices`. */
export class SupermarketPricesError extends UserError {
  /** The HTTP status, or null when no usable answer came back. */
  status: number | null;
  /** Seconds to leave it, after a 429 too long to wait out. */
  retryAfter: number | null;
  constructor(message: string, status: number | null = null, retryAfter: number | null = null) {
    super(message);
    this.name = "SupermarketPricesError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

type Json = Record<string, unknown>;
const isObject = (x: unknown): x is Json => typeof x === "object" && x !== null && !Array.isArray(x);
const text = (x: unknown) => (typeof x === "string" ? x : null);
const number = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);

// One odd row shouldn't lose the rest: rows without the basics are left out, and other odd values become null.
function toPrice(x: unknown): Price | null {
  if (!isObject(x)) return null;
  const observed_at = text(x.observed_at), price = number(x.price);
  if (observed_at === null || price === null) return null;
  return {
    observed_at, price, member_price: number(x.member_price), was_price: number(x.was_price),
    unit_price: text(x.unit_price), offer: text(x.offer),
  };
}
function toProduct(x: unknown): Product | null {
  const price = toPrice(x);
  if (!price || !isObject(x)) return null;
  const id = text(x.id), store = text(x.store), name = text(x.name);
  if (id === null || store === null || name === null) return null;
  return {
    ...price, id, store, name, url: text(x.url), image: text(x.image), currency: text(x.currency),
    first_seen: text(x.first_seen), last_seen: text(x.last_seen),
  };
}
function toStore(x: unknown): Store | null {
  if (!isObject(x) || typeof x.store !== "string") return null;
  return { store: x.store, products: number(x.products) ?? 0, last_seen: text(x.last_seen) };
}
const badAnswer = () => new SupermarketPricesError("The supermarket prices service sent an answer we can't read.");
function list<T>(x: unknown, read: (row: unknown) => T | null): T[] {
  if (!Array.isArray(x)) throw badAnswer();
  return x.map(read).filter((row) => row !== null);
}

const RETRIES = 3;

export type ClientOptions = {
  key: string;
  /** Milliseconds each try may take */
  timeout?: number;
  /** Milliseconds one call may spend waiting between tries. Cresslet stops a request after 30 seconds. */
  maxWait?: number;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  sleep?: (ms: number) => Promise<unknown>;
};

export function supermarketClient({
  key,
  timeout = 10_000,
  maxWait = 15_000,
  fetch: send = (url, init) => fetch(url, init),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
}: ClientOptions) {
  async function get(path: string, query: Record<string, string | number | boolean | undefined> = {}): Promise<Json> {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) if (value !== undefined) params.set(name, String(value));
    const url = `${BASE}${path}${params.size ? `?${params}` : ""}`;

    let waited = 0;
    for (let tries = 0; ; tries++) {
      let res: Response, body: string;
      try {
        res = await send(url, {
          headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
          signal: AbortSignal.timeout(timeout), // covers reading the body too
        });
        body = await res.text();
      } catch {
        throw new SupermarketPricesError("Couldn't reach the supermarket prices service. Try again later.");
      }
      let json: unknown = null;
      try {
        json = JSON.parse(body);
      } catch {
        // not JSON: handled below, by status
      }
      if (res.ok) {
        if (!isObject(json)) throw badAnswer();
        return json;
      }

      const { status } = res;
      const said = isObject(json) ? text(json.error) : null;
      if (status === 401) {
        throw new SupermarketPricesError("The supermarket prices key is missing, wrong or revoked: a new SUPERMARKET_PRICES_API_KEY is needed.", status);
      }
      if (status !== 429 && status < 500) {
        // its own words are for us: the owner is only shown ours
        if (said) console.error(`Supermarket prices service, ${status}: ${said.slice(0, 200)}`);
        throw new SupermarketPricesError(`The supermarket prices service answered with an error (${status}).`, status);
      }

      // a missing or unreadable Retry-After counts as a minute, which is what the limit is measured over
      const header = res.headers.get("Retry-After")?.trim() ?? "";
      const retryAfter = status === 429 ? (/^\d+$/.test(header) ? Number(header) : 60) : null;
      const wait = retryAfter === null ? 500 * 2 ** tries : retryAfter * 1000;
      if (tries >= RETRIES || waited + wait > maxWait) {
        throw new SupermarketPricesError(
          status === 429 ? "Too many supermarket price checks at once. Try again in a minute." : "The supermarket prices service isn't working. Try again later.",
          status, retryAfter);
      }
      waited += wait;
      await sleep(wait);
    }
  }

  async function stores(): Promise<Store[]> {
    return list((await get("/stores")).stores, toStore);
  }

  async function products(query: ProductQuery = {}): Promise<ProductPage> {
    const page = await get("/products", query);
    const found = list(page.products, toProduct);
    return { products: found, total: number(page.total) ?? found.length, next_offset: number(page.next_offset) };
  }

  /** A product and its prices, newest first (1000 at most), or null if there's no product with that id. */
  async function product(id: string): Promise<{ product: Product; history: Price[] } | null> {
    try {
      const found = await get("/product", { id });
      const item = toProduct(found.product);
      if (!item) throw badAnswer();
      return { product: item, history: list(found.history, toPrice) };
    } catch (e) {
      if (e instanceof SupermarketPricesError && e.status === 404) return null;
      throw e;
    }
  }

  /** Every match, a page at a time as you loop. Stop early when you have enough: each page is a request. */
  async function* allProducts(query: Omit<ProductQuery, "offset"> = {}): AsyncGenerator<Product, void, undefined> {
    let offset = 0;
    for (;;) {
      const page = await products({ limit: 200, ...query, offset });
      yield* page.products;
      if (page.next_offset === null) return;
      if (page.next_offset <= offset) throw badAnswer(); // or we'd loop for ever
      offset = page.next_offset;
    }
  }

  return { stores, products, product, allProducts };
}

/** The client with the app's key. Call it inside a handler. */
export function supermarketPrices() {
  const key = secrets.optional("SUPERMARKET_PRICES_API_KEY");
  if (!key) throw new SupermarketPricesError("Set the SUPERMARKET_PRICES_API_KEY secret to look up supermarket prices.");
  return supermarketClient({ key });
}
