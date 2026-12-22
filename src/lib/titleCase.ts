// How every recipe name is written: ours (r() in lib/planRecipes.ts) and people's own (lib/recipes.ts). Only capitals ever change, never
// the wording, spelling, punctuation, numbers or symbols. No imports here: lib/planRecipes.ts loads before lib/food.ts.

const set = (s: string) => new Set(s.split(" "));
/** Articles, coordinating conjunctions, "to", and prepositions of up to 3 letters. The last row is the ones in borrowed names, like chilli con carne. */
const SMALL = set("a an the and but for nor or so yet n to as at by in of off on out per up via "
  + "à al au aux con de du en la le");
/** Verbs (and a few other words) that make the short word after them an adverb: "Use Up", "Tuck In", "Sunny Side Up". */
const PHRASAL: Record<string, Set<string>> = {
  up: set("back beef clear cook cut fry heat jazz level mash mix pick roll round serve set side sign spice top use wake warm whip"),
  in: set("check dig log sign tuck"),
  out: set("clean clear eat inside pig take try work"),
  off: set("bake cook finish kick polish show"),
  on: set("bring carry log sign"),
};
const PRONOUNS = set("it me them us you");
/** Written in capitals however they're typed. */
const ACRONYMS = set("bbq blt uk");
/** Left as typed after a number: "500 kcal". */
const UNITS = set("g kg mg oz lb ml cl l tsp tbsp cm mm kcal kj min mins hr hrs");

/** "logging" → log, "using" → use */
const isVerb = (word: string, verbs: Set<string>) => {
  const stem = word.replace(/(ing|ed|s)$/, "");
  return [word, stem, `${stem}e`, stem.replace(/(.)\1$/, "$1")].some((w) => verbs.has(w));
};
const isLink = (s: string) => /^(https?:|www\.)/i.test(s) || /[@_]|\p{L}\.\p{L}{2,}/u.test(s);

/** "one-pot beans on toast: a classic" → "One-Pot Beans on Toast: A Classic". Doing it twice changes nothing. */
export function titleCase(title: string): string {
  // typed with caps lock on, rather than a short name that's all acronyms
  const text = /\p{Ll}/u.test(title) || !/\p{Lu}{5}/u.test(title) ? title : title.toLowerCase();
  const links = [...text.matchAll(/\S+/g)].filter((m) => isLink(m[0])).map((m) => [m.index, m.index + m[0].length]);
  // the parts of a hyphenated word count as words
  const words = [...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)*/gu)].map((m) => ({ word: m[0], low: m[0].toLowerCase(), at: m.index, end: m.index + m[0].length }));
  let out = "", done = 0;
  words.forEach(({ word, low, at, end }, i) => {
    const before = words[i - 1];
    const gap = text.slice(before?.end ?? 0, at);
    const joined = gap === "-" || gap === "‑";
    const starts = !before || /[:—?!]/.test(gap) || (!joined && /^[-‑][\p{L}\p{N}]/u.test(text.slice(end)));
    const adverb = () => {
      const verbs = PHRASAL[low];
      if (!verbs || !before || !/^[\s\-‑]+$/.test(gap)) return false;
      return isVerb(before.low, verbs) || (PRONOUNS.has(before.low) && i > 1 && isVerb(words[i - 2].low, verbs));
    };
    const cased = links.some(([a, b]) => at >= a && at < b) ? word
      : ACRONYMS.has(low) ? low.toUpperCase()
      : UNITS.has(low) && /^\s+$/.test(gap) && /^\d+$/.test(before?.word ?? "") ? word
      : SMALL.has(low) ? (starts || i === words.length - 1 || adverb() ? low[0].toUpperCase() + low.slice(1) : low)
      // a capital further in means a brand, acronym or unit: iPhone, HP, kWh
      : /^.+\p{Lu}/u.test(word) ? word
      : word[0].toUpperCase() + word.slice(1);
    out += text.slice(done, at) + cased;
    done = end;
  });
  return out + text.slice(done);
}
