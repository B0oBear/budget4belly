// Reads a filled-in meal template (public/meal-template.xlsx or .txt) into recipes. Runs in the browser; the server
// checks what comes out again. Change a heading here and in the templates together.
import type { Slot } from "./food";
import { checkRecipe, parseCount, parseLine, parseQty, parseUnit, parseWeight, type Line, type RecipeInput } from "./recipes";
import type { Cell } from "./xlsx";
import { UserError } from "./userError";

export type Imported = { meals: RecipeInput[]; problems: { meal: string; messages: string[] }[] };
/** A meal as read so far. The fields are what was typed; `errors` are about single lines of the file. */
type Draft = { where: string; name: string; type: string; servings: unknown; portion: unknown; mins: unknown; category: string; ingredients: Line[]; steps: string[]; errors: string[] };
const draft = (where: string, name: string): Draft =>
  ({ where, name, type: "", servings: "", portion: "", mins: "", category: "", ingredients: [], steps: [], errors: [] });
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function finish(drafts: Draft[]): Imported {
  const out: Imported = { meals: [], problems: [] };
  const seen = new Set<string>();
  for (const d of drafts) {
    const messages = [...d.errors];
    // a line that couldn't be read is already reported, so "add at least one ingredient" would only confuse
    if (!messages.length) {
      try {
        const recipe = checkRecipe({
          name: d.name, slot: d.type.trim().toLowerCase() as Slot, servings: parseCount(d.servings), portion: parseWeight(d.portion),
          mins: parseCount(d.mins), category: d.category, ingredients: d.ingredients, steps: d.steps,
        });
        if (seen.has(recipe.name.toLowerCase())) throw new UserError("Another meal in this file has the same name");
        seen.add(recipe.name.toLowerCase());
        out.meals.push(recipe);
      } catch (e) {
        messages.push(message(e));
      }
    }
    if (messages.length) out.problems.push({ meal: `${d.name || "Meal with no name"} (${d.where})`, messages });
  }
  return out;
}

const COLUMNS = { name: "meal name", type: "meal type", servings: "servings", portion: "portion weight", mins: "minutes", ingredient: "ingredient", qty: "quantity", unit: "unit", step: "step", category: "category" };
type Column = keyof typeof COLUMNS;

/** A meal starts on the row with its name. The rows under it, with no name, hold its other ingredients and steps. */
export function readRows(rows: Cell[][]): Imported {
  const str = (c: Cell | undefined) => (typeof c === "object" ? "" : String(c ?? "").trim());
  const find = (row: Cell[], c: Column) => row.findIndex((cell) => str(cell).toLowerCase().startsWith(COLUMNS[c]));
  const top = rows.findIndex((r) => find(r, "name") >= 0 && find(r, "ingredient") >= 0);
  if (top < 0) throw new UserError("We couldn't find the template's column headings. Download the template and fill that in");
  const at = Object.fromEntries((Object.keys(COLUMNS) as Column[]).map((c) => [c, find(rows[top], c)])) as Record<Column, number>;
  const missing = (Object.keys(COLUMNS) as Column[]).filter((c) => at[c] < 0 && c !== "portion" && c !== "mins" && c !== "category");
  if (missing.length) throw new UserError(`The file is missing the "${COLUMNS[missing[0]]}" column. Download the template again to see how it should look`);

  const drafts: Draft[] = [];
  rows.slice(top + 1).forEach((row, i) => {
    const where = `row ${top + i + 2}`;
    const cell = (c: Column) => row[at[c]] ?? "";
    if (!row.some((c) => typeof c === "object" || str(c))) return;
    const name = str(cell("name"));
    let d = drafts.at(-1);
    // repeating the name on every row works too
    if (!d || (name && name !== d.name)) {
      d = draft(where, name);
      drafts.push(d);
    }
    if (!d.type) d.type = str(cell("type"));
    if (!d.category) d.category = str(cell("category"));
    for (const c of ["servings", "portion", "mins"] as const) if (d[c] === "") d[c] = str(cell(c));
    const ingredient = str(cell("ingredient"));
    const qty = cell("qty");
    if (ingredient) {
      const unit = parseUnit(str(cell("unit")));
      if (typeof qty === "object") d.errors.push(`Row ${top + i + 2}: Excel turned the quantity of ${ingredient} into a date. Type it as 0.5 rather than 1/2`);
      else if (!(parseQty(qty) > 0)) d.errors.push(`Row ${top + i + 2}: ${ingredient} needs a quantity, like 250, 1.5 or 1/2`);
      else if (!unit) d.errors.push(`Row ${top + i + 2}: we don't know the unit "${str(cell("unit"))}"`);
      else d.ingredients.push({ qty: parseQty(qty), unit, name: ingredient });
    } else if (typeof qty === "object" || str(qty) || str(cell("unit"))) d.errors.push(`Row ${top + i + 2}: there's a quantity or unit with no ingredient`);
    const step = str(cell("step"));
    if (step) d.steps.push(step);
  });
  return finish(drafts);
}

export function readText(text: string): Imported {
  const drafts: Draft[] = [];
  let part: "ingredients" | "steps" | null = null;
  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const field = /^(meal|type|category|servings|portion weight|minutes|ingredients|steps)\s*:\s*(.*)$/i.exec(line);
    const key = field?.[1].toLowerCase();
    if (field && key === "meal") {
      part = null;
      drafts.push(draft(`line ${i + 1}`, field[2]));
      return;
    }
    const d = drafts.at(-1);
    if (!d) throw new UserError(`Line ${i + 1} comes before any meal. Start each meal with a line like "MEAL: Beef Chilli"`);
    if (field && key !== "ingredients" && key !== "steps") {
      d[({ type: "type", category: "category", servings: "servings", "portion weight": "portion", minutes: "mins" } as const)[key as "type"]] = field[2];
      part = null;
      return;
    }
    if (field) part = key as "ingredients" | "steps";
    const rest = (field ? field[2] : line).replace(/^[-*•]\s*/, "");
    if (!rest) return;
    if (part === "steps") {
      const step = rest.replace(/^\d+[.)](\s+|$)/, "");
      if (step) d.steps.push(step);
    }
    else if (part === "ingredients") {
      try {
        d.ingredients.push(parseLine(rest));
      } catch (e) {
        d.errors.push(`Line ${i + 1}: ${message(e)}`);
      }
    } else d.errors.push(`Line ${i + 1}: we don't know what "${rest.slice(0, 40)}" is. Put it under INGREDIENTS: or STEPS:`);
  });
  // a block of the template left blank isn't a mistake
  return finish(drafts.filter((d) => d.name || d.type || d.servings || d.ingredients.length || d.steps.length || d.errors.length));
}

function decode(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // older Windows editors
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Reads a filled-in template. Throws a message fit to show when it can't be read at all. */
export async function readMealFile(file: File): Promise<Imported> {
  if (file.size > 5_000_000) throw new UserError("That file is over 5MB. Split it into smaller ones");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = file.name.toLowerCase().split(".").pop();
  let out: Imported;
  if (type === "txt") out = readText(decode(bytes));
  else if (type === "xlsx") {
    const { readXlsx } = await import("./xlsx");
    let sheets;
    try {
      sheets = readXlsx(bytes);
    } catch {
      throw new UserError("We couldn't open that workbook. Save it again as an Excel workbook (.xlsx), without a password");
    }
    const sheet = sheets.find((s) => s.name.trim().toLowerCase() === "meals") ?? sheets[0];
    out = readRows(sheet?.rows ?? []);
  } else throw new UserError("Choose an Excel workbook (.xlsx) or a text file (.txt)");
  if (!out.meals.length && !out.problems.length) throw new UserError("There are no meals in that file yet. Fill in the template, save it and choose it again");
  return out;
}

