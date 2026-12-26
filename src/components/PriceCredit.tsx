import { dayText, type BasePrice } from "../lib/averages";
import { shopName } from "../lib/shops";
import { list } from "./ui";

/** Wherever costs are shown: the credit the ONS's licence asks for, and how old any supermarket prices are. */
export function PriceCredit({ base }: { base: Record<string, BasePrice> }) {
  const all = Object.values(base);
  const shops = all.filter((p) => p.source === "shop");
  const oldest = shops.map((p) => p.pricedOn).sort()[0];
  return (
    <>
      {all.some((p) => p.source === "ons") && (
        <p className="muted small">
          UK average prices: <a href="https://www.ons.gov.uk/economy/inflationandpriceindices/articles/shoppingpricescomparisontool/latest">Office for National Statistics</a>, adjusted to our pack sizes, under the{" "}
          <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>.
        </p>
      )}
      {oldest && (
        <p className="muted small">
          Some prices are from {list([...new Set(shops.map((p) => shopName(p.shop ?? "a supermarket")))].sort())}, adjusted to our pack sizes. The oldest was seen on {dayText(oldest)}, so they may have changed.
        </p>
      )}
    </>
  );
}
