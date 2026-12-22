import type { BasePrice } from "../lib/averages";

/** The credit the ONS's licence asks for, wherever costs built on its averages are shown. */
export function PriceCredit({ base }: { base: Record<string, BasePrice> }) {
  if (!Object.values(base).some((p) => p.source === "ons")) return null;
  return (
    <p className="muted small">
      UK average prices: <a href="https://www.ons.gov.uk/economy/inflationandpriceindices/articles/shoppingpricescomparisontool/latest">Office for National Statistics</a>, adjusted to our pack sizes, under the{" "}
      <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>.
    </p>
  );
}
