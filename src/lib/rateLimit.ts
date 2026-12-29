// Who an attempt comes from and whether they've had too many. No Cresslet bindings here, so tests can import it:
// the kv counters come in as `incr` (server/auth.server.ts passes them).

/** Who limits count. `id` is one connection; `network` is the wider block of addresses its provider may have given one customer. */
export type Client = { id: string; network: string; known: boolean };

const UNKNOWN: Client = { id: "unknown", network: "unknown", known: false };

/**
 * The client from the `cf-connecting-ip` header, which Cloudflare sets itself, over anything the visitor sent. IPv6
 * counts by its /64 (one connection has all of it), and its network is the /48. Never fall back to `x-forwarded-for`:
 * Cloudflare adds to what the visitor sent and Cresslet passes it on, so its first address can be made up.
 */
export function clientOf(header: string | null | undefined): Client {
  const ip = header?.trim() ?? "";
  if (/^\d+(\.\d+){3}$/.test(ip)) return ip.split(".").every((n) => Number(n) < 256) ? v4(ip.split(".").map(Number)) : UNKNOWN;
  if (!ip.includes(":") || !/^[\da-f:.]+$/i.test(ip)) return UNKNOWN;
  let host: string;
  try {
    host = new URL(`http://[${ip}]/`).hostname.slice(1, -1); // compresses it and writes any IPv4 part as hex
  } catch {
    return UNKNOWN;
  }
  const [head, tail = []] = host.split("::").map((s) => (s ? s.split(":") : []));
  const groups = [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail].map((g) => parseInt(g, 16));
  // ::ffff:1.2.3.4 is the IPv4 address 1.2.3.4
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) return v4(groups.slice(6).flatMap((g) => [g >> 8, g & 255]));
  const first = (n: number) => `${groups.slice(0, n).map((g) => g.toString(16)).join(":")}::/${n * 16}`;
  return { id: first(4), network: first(3), known: true };
}
const v4 = (bytes: number[]): Client => ({ id: bytes.join("."), network: bytes.join("."), known: true });

/** `kv.incr`: adds to a counter in one step and gives the new number, so attempts made at once can't share a place. */
export type Incr = (key: string, by: number, opts: { ttl: number }) => Promise<number>;
/** `max` attempts in `seconds`, counted under `key`. */
export type Limit = { key: string; max: number; seconds: number };

/** How many times the usual limit everyone whose address isn't known gets between them. */
const SHARED = 10;

/** Counts an attempt by this client. */
export const perClient = (scope: string, client: Client, max: number, seconds: number): Limit =>
  ({ key: `rl:${scope}:ip:${client.id}`, max: client.known ? max : max * SHARED, seconds });

/** Counts an attempt against each limit in turn, before it's made. Gives the limit it's over, if any, and a way to take the attempt back. */
export async function take(incr: Incr, limits: Limit[]): Promise<{ over: Limit | null; refund: () => Promise<void> }> {
  const taken: Limit[] = [];
  const refund = async () => { for (const l of taken.splice(0)) await incr(l.key, -1, { ttl: l.seconds }); };
  for (const l of limits) {
    // the window is part of the key, so a refund that comes after it ended can't add to the next one's allowance
    const key = `${l.key}:${Math.floor(Date.now() / 1000 / l.seconds)}`;
    taken.push({ ...l, key });
    if ((await incr(key, 1, { ttl: l.seconds })) > l.max) return { over: l, refund };
  }
  return { over: null, refund };
}

/** Like `take` for one limit, but a refused attempt doesn't keep a place: otherwise ones made at once could leave it full after the rest are given back. */
export async function takeOne(incr: Incr, limit: Limit) {
  const taken = await take(incr, [limit]);
  if (taken.over) await taken.refund();
  return taken;
}

/** Wrong guesses at one account from everywhere in an hour, after which each network gets `CAREFUL` more. */
export const ACCOUNT = 50;
export const CAREFUL = 5;
/**
 * Counts a guess at an account's password: 10 in 10 minutes from one client, and 30 across accounts. `account` is
 * whatever they claim to be, so an account that doesn't exist is limited just the same. Many clients guessing at one
 * account can't lock its owner out: past `ACCOUNT` everyone gets fewer guesses, but each network still has its own.
 */
export async function takeGuess(incr: Incr, scope: string, account: string, client: Client) {
  const own = await take(incr, [perClient(`${scope}:${account}`, client, 10, 600), perClient(scope, client, 30, 600)]);
  if (own.over) return own;
  const all = await take(incr, [{ key: `rl:${scope}:account:${account}`, max: ACCOUNT, seconds: 3600 }]);
  const careful = all.over ? await take(incr, [perClient(`${scope}:${account}:careful`, { ...client, id: client.network }, CAREFUL, 3600)]) : null;
  return { over: careful?.over ?? null, refund: async () => { for (const t of [own, all, careful]) await t?.refund(); } };
}
