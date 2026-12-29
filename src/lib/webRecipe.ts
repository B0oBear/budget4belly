// Reads a recipe out of a web page, from the schema.org data (JSON-LD) that recipe sites include for search engines.
// It only makes a draft: people look it over in the recipe form, and checkRecipe checks it when they save.
import type { Items, Slot } from "./food";
import { knownId, parseLine, plainFractions, type Unit } from "./recipes";
import { UserError } from "./userError";

/** `qty` is null when the page gives no amount, so nobody saves it without choosing one or taking the ingredient out. */
export type DraftLine = { qty: number | null; unit: Unit; name: string; /** the line on the website, to check ours against */ said?: string };
export type WebRecipe = {
  name: string; slot: Slot; servings: number | null; mins: number | null; ingredients: DraftLine[]; steps: string[];
  /** The site it came from, like bbc.co.uk */
  site: string;
};

type Json = Record<string, unknown>;
const isObject = (x: unknown): x is Json => typeof x === "object" && x !== null && !Array.isArray(x);
const many = (x: unknown): unknown[] => (Array.isArray(x) ? x : x == null ? [] : [x]);

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", frac12: "½", frac14: "¼", frac34: "¾", deg: "°", ndash: "–", mdash: "—",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", ccedil: "ç", ntilde: "ñ", uuml: "ü", ouml: "ö", times: "×",
};
const decode = (s: string) => s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (all, dec, hex, name) => {
  if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : all;
  const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : "";
});
/** Text without its tags. Some sites encode it twice. */
const plain = (x: unknown) =>
  typeof x === "string" || typeof x === "number" ? decode(decode(String(x))).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "";

function findRecipe(x: unknown, depth = 0): Json | null {
  if (depth > 6) return null;
  if (Array.isArray(x)) {
    for (const v of x) {
      const found = findRecipe(v, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (!isObject(x)) return null;
  if (many(x["@type"]).some((t) => typeof t === "string" && /(^|\/)Recipe$/.test(t))) return x;
  return findRecipe(x["@graph"], depth + 1) ?? findRecipe(x.mainEntity, depth + 1);
}

/** "PT1H30M" as 90. */
function minutes(x: unknown): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:[\d.]+S)?)?$/i.exec(plain(x));
  const n = m ? +(m[1] ?? 0) * 1440 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0) : 0;
  return n > 0 && n <= 1440 ? n : null;
}
function servings(x: unknown): number | null {
  for (const v of many(x)) {
    const n = Number(/\d+/.exec(plain(v))?.[0]);
    if (n >= 1 && n <= 50) return n;
  }
  return null;
}
function slotOf(x: Json): Slot {
  // the site's own category says more than its keywords, which can be a long list
  for (const v of [x.recipeCategory, x.name, x.keywords]) {
    const s = many(v).map(plain).join(" ").toLowerCase();
    if (/\b(breakfasts?|brunch)\b/.test(s)) return "breakfast";
    if (/\b(main|mains|dinners?|supper)\b/.test(s)) return "dinner";
    if (/\b(lunch|lunches|light meals?|sandwich(es)?)\b/.test(s)) return "lunch";
    if (/\b(desserts?|puddings?|snacks?|cakes?|baking|biscuits?|cookies?|treats?)\b/.test(s)) return "snack";
  }
  return "dinner";
}

/** Splits a step that's too long for ours between sentences. */
function fit(step: string, max = 500): string[] {
  if (step.length <= max) return [step];
  const out: string[] = [];
  for (const s of step.split(/(?<=[.!?])\s+/)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + s.length < max) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
  }
  return out;
}
function stepsOf(x: unknown): string[] {
  if (typeof x === "string") {
    return decode(decode(x)).split(/\r?\n|<\/(?:p|li|div)>|<br\s*\/?>/i).map((s) => plain(s).replace(/^(?:step\s*)?\d+[.):]\s+/i, "")).filter(Boolean).flatMap((s) => fit(s));
  }
  if (Array.isArray(x)) return x.flatMap(stepsOf);
  if (!isObject(x)) return [];
  return x.itemListElement ? stepsOf(x.itemListElement) : stepsOf(x.text ?? x.name);
}

const NUM = String.raw`(?:(?:\d+\s+)?\d+\s*\/\s*\d+|\d+(?:\.\d+)?)`;
const MEASURE = String.raw`(?:kg|g|ml|cl|litres?|l|fl\.?\s*oz|oz|lb|pints?|tbsp|tsp|cups?)\b`;
const re = (s: string, flags = "i") => new RegExp(s, flags);
/** "60g/2 1/4oz": the same amount in two systems. */
const BOTH = re(String.raw`(${NUM}\s*${MEASURE})\s*\/\s*${NUM}\s*${MEASURE}(?:\s*${NUM}\s*oz\b)?`, "gi");
const RANGE = re(String.raw`^${NUM}\s*(?:${MEASURE})?\s*(?:-|–|—|to)\s*(?=${NUM})`);
const CONTAINER = "(?:tin|can|jar|pack|packet|pouch|carton|tub|bag|block|bottle|punnet|ball|sachet)";
/** "2 x 400g tins black beans", "400g can tomatoes", "2 x 150g salmon fillets" */
const SIZED = re(String.raw`^(?:(\d+)\s*[x×]\s*|(\d+)\s+)?(${NUM})\s*(kg|g|ml|litres?|l|oz)\s+(?:(${CONTAINER})s?\b\s*(?:of\s+)?)?(.+)$`);
/** Amounts that can't be weighed or counted. */
const VAGUE = re(String.raw`^(?:${NUM}\s+|an?\s+|some\s+|(?:small|large|big|good|generous)\s+)*(pinch|handful|bunch|sprig|knob|splash|drizzle|dash|glug|squeeze|sprinkle|sprinkling)(?:e?s)?\b\s*(?:of\s+)?`);
const LENGTH = re(String.raw`^${NUM}[\s-]*(?:cm|mm|inch(?:es)?|in)\b(?:\s*\/\s*${NUM}[\s-]*(?:cm|inch(?:es)?|in)\b)?\s*(?:pieces?|knobs?|sticks?)?\s*(?:of\s+)?`);
/** Words that say how it's cut or how big it is, never what it is. "Ground" and "dried" do say what it is. */
const PREP = /^(?:(?:extra[- ])?large|medium|small|ripe|fresh|freshly|finely|roughly|coarsely|thinly|thickly|chopped|sliced|diced|crushed|grated|minced|peeled|cubed|shredded|toasted|beaten|melted|softened|cooked|boneless|skinless|skin-on|bone-in|good[- ]quality|organic|free[- ]range|heaped|level|and|freshly ground(?= black))\s+/i;

/** The ingredient without how to prepare it: "ripe bananas, mashed" is bananas. One of ours when the line names one. */
function nameOf(s: string, items: Items): string {
  const parts = s.replace(/\s+(?:plus|and)\s+(?:a little\s+|a bit\s+)?(?:extra|more)\b.*$/i, "").replace(/^(?:of|about|approx\.?)\s+/i, "").split(/\s*[,;]\s*|\s+[–—-]\s+/).filter(Boolean);
  // "boneless, skinless chicken thighs"
  while (parts.length > 1 && !`${parts[0]} `.replace(re(PREP.source, "i"), "").trim()) parts.shift();
  const whole = (parts[0] ?? "").replace(/\s+(?:to (?:serve|taste|garnish|finish)|for (?:frying|greasing|brushing|dusting|serving|drizzling|garnish)|as needed)\b.*$/i, "").trim();
  const known = (name: string): string | null => {
    for (let n = name; n; ) {
      if (knownId(n, items)) return n;
      const shorter = n.replace(PREP, "");
      if (shorter === n) return null;
      n = shorter;
    }
    return null;
  };
  // "agave syrup or brown sugar": either will do, so the first we know the price of
  for (const n of [whole, ...whole.split(/\s+or\s+/i)]) {
    const found = known(n);
    if (found) return found;
  }
  return whole;
}

/** Without anything in brackets, even brackets in brackets or one left open. */
function noBrackets(s: string) {
  let out = s;
  for (let last = ""; out !== last; ) {
    last = out;
    out = out.replace(/\([^()]*\)|\[[^[\]]*\]/g, " ");
  }
  return out.replace(/\(.*$/, "").replace(/\)/g, " ");
}

/** One ingredient as a site writes it, like "60g/2¼oz unsalted butter (or vegan alternative)". Most lines give one. */
export function readIngredient(raw: string, items: Items): DraftLine[] {
  let s = plainFractions(noBrackets(plain(raw).replace(/⁄/g, "/"))).replace(/\s+/g, " ").replace(/\s+([,;])/g, "$1").trim();
  s = s.replace(/^(?:the\s+)?(?:(?:finely|freshly)\s+)?(?:grated\s+|squeezed\s+)?(?:juice|zest)(?:\s+and\s+(?:juice|zest))?\s+of\s+/i, "")
    .replace(/^(?:about|approx\.?|approximately|around|roughly(?=\s+\d))\s+/i, "").replace(/^half(?:\s+an?)?\s+/i, "1/2 ").replace(/^one\s+/i, "1 ")
    .replace(BOTH, "$1").replace(RANGE, "").replace(re(String.raw`^(${NUM})\s+(?:heaped|level|rounded|generous|scant)\s+`), "$1 ");
  // "1 x 570g jar or 2 x 400g tins black beans": the first has no name, so it's the second
  s = s.replace(re(String.raw`^[^,]*\b${CONTAINER}s?\s+or\s+(?=\d)`), "");
  if (!s) return [];
  // "1 tsp each cumin, turmeric and coriander"
  const each = re(String.raw`^(${NUM}\s*[a-z]*)\s+each(?:\s+of)?:?\s+(.+)$`).exec(s);
  if (each) return each[2].split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*/).filter(Boolean).flatMap((name) => readIngredient(`${each[1]} ${name}`, items));

  const seasoning = /^(?:sea |table |flaky )?salt(?: flakes)?(?: and |\s*&\s*)(?:freshly )?(?:ground )?(?:black )?pepper\b/i.test(s);
  if (seasoning) return ["salt", "black pepper"].map((name) => ({ qty: PINCH, unit: "tsp", name }));
  const vague = VAGUE.exec(s);
  if (vague) return [{ qty: vague[1].toLowerCase() === "pinch" ? PINCH : null, unit: "tsp", name: nameOf(s.slice(vague[0].length), items) }];
  const length = LENGTH.exec(s);
  if (length) return [{ qty: null, unit: "g", name: nameOf(s.slice(length[0].length), items) }];
  const pounds = re(String.raw`^(${NUM})\s*lb\s+(${NUM})\s*oz\s+(.+)$`).exec(s);
  if (pounds) return [{ qty: parseLine(pounds[1]).qty * 16 + parseLine(pounds[2]).qty, unit: "oz", name: nameOf(pounds[3], items) }];
  const sized = SIZED.exec(s);
  if (sized && (sized[5] || sized[1])) {
    const { qty, unit } = parseLine(`${sized[3]} ${sized[4]}`);
    const count = +(sized[1] ?? sized[2] ?? 1);
    const name = nameOf(sized[6], items);
    // what's in a tin once it's drained is ours to know, so count tins rather than weigh them
    if (/^(tin|can)$/i.test(sized[5] ?? "")) return [{ qty: count * (unit === "g" && qty === 800 ? 2 : 1), unit: "tin", name }];
    return [{ qty: count * qty, unit, name }];
  }
  try {
    const { qty, unit, name } = parseLine(s);
    if (!name) return [];
    return [{ qty: qty > 0 && Number.isFinite(qty) ? qty : null, unit, name: nameOf(name, items) }];
  } catch {
    const name = nameOf(s, items);
    const id = knownId(name, items);
    // seasoning to taste
    if (id === "salt" || id === "blackpepper") return [{ qty: PINCH, unit: "tsp", name }];
    return name ? [{ qty: null, unit: "g", name }] : [];
  }
}
const PINCH = 0.125;

/** The recipe on a page, or null when it hasn't got one we can read. */
export function readPage(html: string, url: string, items: Items): WebRecipe | null {
  for (const [, body] of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      // some sites leave line breaks inside their strings, which JSON doesn't allow
      data = JSON.parse(body.replace(/^\s*(?:<!--|\/\*<!\[CDATA\[\*\/|<!\[CDATA\[)|(?:-->|\/\*\]\]>\*\/|\]\]>)\s*$/g, "").replace(/[\u0000-\u001f]+/g, " "));
    } catch {
      continue;
    }
    const x = findRecipe(data);
    if (!x) continue;
    const ingredients = many(x.recipeIngredient ?? x.ingredients).slice(0, 100)
      .flatMap((v) => readIngredient(plain(v), items).map((l) => ({ ...l, said: plain(v) })))
      // from the tap, so there's nothing to buy
      .filter((l) => !/^(?:(?:just[- ])?(?:boiling|boiled|hot|warm|lukewarm|tepid|cold|iced?|tap)\s+)*water$/i.test(l.name));
    const steps = stepsOf(x.recipeInstructions).slice(0, 100);
    if (!ingredients.length && !steps.length) continue;
    return {
      name: plain(x.name ?? x.headline), slot: slotOf(x), servings: servings(x.recipeYield ?? x.yield),
      mins: minutes(x.totalTime) ?? (((minutes(x.prepTime) ?? 0) + (minutes(x.cookTime) ?? 0)) || null),
      ingredients, steps, site: new URL(url).hostname.replace(/^www\./, ""),
    };
  }
  return null;
}

/** A link someone typed, as one we're willing to open: a public website, never an address inside a network. Throws a message fit to show. */
export function checkLink(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  let url: URL | null = null;
  try {
    if (s && s.length <= 2000) url = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s}`);
  } catch {
    // the message below
  }
  if (!url || !/^https?:$/.test(url.protocol) || url.port || url.username || url.password
    || !/^(?:[a-z\d-]+\.)+[a-z][a-z\d-]*$/.test(url.hostname) || /\.(?:local|localhost|internal|lan|arpa|test)$/.test(url.hostname)) {
    throw new UserError("Paste the full link to a recipe, like https://www.bbc.co.uk/food/recipes/…");
  }
  url.hash = "";
  return url.href;
}
