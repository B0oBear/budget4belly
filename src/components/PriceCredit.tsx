import { dayText, type BasePrice } from "../lib/basePrice";
import { shopName } from "../lib/shops";
import { list } from "./ui";

/** Wherever costs are shown: whose prices they are, and how old. */
export function PriceCredit({ base }: { base: Record<string, BasePrice> }) {
  const shops = Object.values(base).filter((p) => p.source === "shop");
  const oldest = shops.map((p) => p.pricedOn).sort()[0];
  return oldest && (
    <p className="muted small">
      Prices are the cheapest we found at {list([...new Set(shops.map((p) => shopName(p.shop ?? "a supermarket")))].sort())}, adjusted to our pack sizes. The oldest was seen on {dayText(oldest)}, so they may have changed.
    </p>
  );
}
