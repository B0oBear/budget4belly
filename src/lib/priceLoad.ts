// Loading supermarket prices from a computer: what scripts/load-prices.ts and /api/products (routes/api/products.ts) need, kept here so tests can import it.
import type { ShopProduct } from "./shops";

/** The most a load may be, in bytes. A full load was 4,830 products in December 2026, which is about 2 MB going by made-up ones. */
export const MAX_LOAD = 10_000_000;

const LOCAL = ["localhost", "127.0.0.1", "[::1]"];
/** The app to load prices into. Throws unless it's on https or this computer, because the key goes with the request. */
export function appAddress(typed: string): string {
  const url = URL.parse(typed);
  if (!url || !(url.protocol === "https:" || (url.protocol === "http:" && LOCAL.includes(url.hostname)))) {
    throw new Error(`Prices can only go to an https:// address, or http://localhost. This isn't one: ${typed}`);
  }
  return url.origin + url.pathname.replace(/\/$/, "");
}

/** Sends the products to the app. Never follows a redirect, which could take the key somewhere else. */
export async function sendPrices(app: string, key: string, list: ShopProduct[]): Promise<{ products: number; matched: number }> {
  const res = await fetch(`${appAddress(app)}/api/products`, {
    method: "POST", redirect: "manual", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(list),
  });
  const answer = await res.text();
  if (res.status >= 300 && res.status < 400) throw new Error(`${app} sent us on to ${res.headers.get("Location")}, so nothing was loaded. Use the app's own address.`);
  if (!res.ok) throw new Error(`${app} answered ${res.status}: ${answer.slice(0, 300)}`);
  return JSON.parse(answer);
}

/** The request's text, or null when it's over `max` bytes. Stops reading there, because Content-Length can be missing or wrong. */
export async function readUpTo(request: Request, max: number): Promise<string | null> {
  if (Number(request.headers.get("Content-Length")) > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader(), decoder = new TextDecoder();
  let text = "", size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}
