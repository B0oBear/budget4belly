// How passwords are stored: PBKDF2-SHA256 via Web Crypto. No Cresslet bindings here, so tests can import it.
//
// OWASP asks for 600,000 iterations, but workerd allows 100,000 in one call, so it's done in passes. Each pass is a whole
// PBKDF2 of the password, with the pass before's 256-bit result as its salt (the first has the random one):
//   T1 = PBKDF2(password, salt, 100,000)    T2 = PBKDF2(password, T1, 100,000)    …    stored: T6
// A pass can't start until the one before has finished, and needs the password as well as its result, so a guess always costs all of them.
//
// Stored as scheme$iterations in all$salt$hash. "pbkdf2" is the old scheme (100,000 iterations, one pass), which still
// verifies and is upgraded when people sign in (upgradePassword in auth.server.ts).
const SCHEME = "pbkdf2-passes";
const PASS = 100_000;
const ITERATIONS = 6 * PASS;

const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, passes: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  let last = salt;
  for (let i = 0; i < passes; i++) last = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: last, iterations: PASS }, key, 256));
  return last;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${SCHEME}$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS / PASS))}`;
}

/** What to check a password against when there's no account. Nothing matches it, and it takes as long as any other wrong password. */
export const NO_ACCOUNT = `${SCHEME}$${ITERATIONS}$${b64(new Uint8Array(16))}$${b64(new Uint8Array(32))}`;

/** A wrong password always costs all the passes of a new hash, or a quick answer would tell people there's an account with an old one. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iterations, salt, hash] = stored.split("$");
  const passes = Number(iterations) / PASS;
  if ((scheme !== SCHEME && scheme !== "pbkdf2") || !Number.isInteger(passes) || passes < 1 || !salt || !hash) return false;
  const want = unb64(hash);
  const got = await derive(password, unb64(salt), passes);
  let diff = want.length ^ got.length;
  for (let i = 0; i < want.length; i++) diff |= want[i] ^ (got[i] ?? 0);
  if (diff === 0) return true;
  if (passes < ITERATIONS / PASS) await derive(password, got, ITERATIONS / PASS - passes);
  return false;
}

/** Whether a stored hash isn't how new ones are made. */
export const outdated = (stored: string) => !stored.startsWith(`${SCHEME}$${ITERATIONS}$`);
