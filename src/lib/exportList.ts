// The shopping list as something to take away: plain text for a notes app, or a Word document (lib/docx.ts).
import { AISLES, amount, isCustom, type ShopItem } from "./food";

export type TakeAway = { title: string; aisles: { name: string; lines: string[] }[]; notes: string[] };

/** `items` and `extras` are what's still to buy. `noPrice` are the ids of items the total can't count. */
export function takeAway({ title, items, extras, noPrice, checkLabels, fmt }: {
  title: string; items: ShopItem[]; extras: string[]; noPrice: string[]; checkLabels: boolean; fmt: (minor: number) => string;
}): TakeAway {
  const line = (i: ShopItem) => {
    const { id, name, pack, unit } = i.ing;
    const qty = isCustom(id) ? amount(i.packs * pack, unit) : `${i.packs} × ${amount(pack, unit)}`;
    return `${name}, ${qty}${noPrice.includes(id) ? "" : ` (${fmt(i.cost)})`}`;
  };
  const aisles = AISLES.map((name) => ({ name, lines: items.filter((i) => i.ing.aisle === name).map(line) }));
  aisles.push({ name: "Anything else", lines: extras });
  const notes: string[] = [];
  if (items.length > noPrice.length) {
    const missing = noPrice.length + extras.length;
    notes.push(`About ${fmt(items.reduce((sum, i) => sum + i.cost, 0))} in total${missing ? `, not counting ${missing} ${missing === 1 ? "item" : "items"} with no price` : ""}.`);
  }
  if (checkLabels) notes.push(`Check every label. Brands differ and recipes change, so look for "may contain" warnings too.`);
  return { title, aisles: aisles.filter((a) => a.lines.length), notes };
}

export const toText = (t: TakeAway) =>
  [t.title, ...t.aisles.map((a) => [a.name.toUpperCase(), ...a.lines.map((l) => `- ${l}`)].join("\n")), ...t.notes].join("\n\n") + "\n";
