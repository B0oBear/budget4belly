// A price everyone sees, and how to say where it comes from. No server imports.
import { shopName } from "./shops";

/**
 * What one of our packs costs. "shop" is worked out from a supermarket product, normally the cheapest one that counts as the item: `shop` and
 * `product` say which. "manual" is one the owner typed in. `pricedOn` is YYYY-MM-DD, or empty when we don't know.
 */
export type BasePrice = { price: number; source: "manual" | "shop"; shop: string | null; product: string | null; pricedOn: string };

export const dayText = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** Where a price comes from and how old it is, to show beside it. */
export const priceNote = (p: BasePrice | undefined) =>
  !p ? "estimate" : p.source === "shop" ? `${shopName(p.shop ?? "a supermarket")}, ${dayText(p.pricedOn)}` : p.pricedOn ? `checked ${dayText(p.pricedOn)}` : "our price";
