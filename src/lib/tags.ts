// Tags: labels people make up for their own meals list, like "Nan's Fave". No imports.
import { UserError } from "./userError";
export const TAG_LIMITS = { each: 10, length: 30 };
/** By recipe id. Meals with none aren't in it. */
export type Tags = Record<string, string[]>;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** Every tag someone has used, by name. */
export const allTags = (tags: Tags) => [...new Set(Object.values(tags).flat())].sort((a, b) => a.localeCompare(b, "en"));

/** Checks one meal's tags. One they've used before keeps its old capitals, so "nan's fave" doesn't make a second. Throws a message fit to show. */
export function checkTags(v: unknown, used: string[]): string[] {
  if (!Array.isArray(v)) throw new UserError("Check the tags");
  const out: string[] = [];
  for (const t of v) {
    const typed = typeof t === "string" ? t.replace(/\s+/g, " ").trim() : "";
    if (!typed) throw new UserError("Type a tag first");
    if (typed.length > TAG_LIMITS.length) throw new UserError(`Keep tags under ${TAG_LIMITS.length} characters`);
    const tag = used.find((u) => same(u, typed)) ?? typed;
    if (!out.some((o) => same(o, tag))) out.push(tag);
  }
  if (out.length > TAG_LIMITS.each) throw new UserError(`A meal can have up to ${TAG_LIMITS.each} tags`);
  return out;
}
