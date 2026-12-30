// A week's meals as an Excel workbook to take away, made in the browser: one row for each planned meal, for one person.
import { batches, mealKey, type PlannedWeek } from "./advice";
import { ingredient, noNutrition, nutrition, SLOTS } from "./food";
import { esc, HEAD, OFFICE, PACKAGE, zipXml } from "./officeFile";
import { dayName, weekDays } from "./plan";

export const PLAN_COLUMNS = ["Day", "Meal", "Food", "Calories", "Protein (g)", "Carbs (g)", "Fat (g)", "Notes"];
/** How wide each column is, in characters. */
const WIDTHS = [12, 11, 48, 10, 12, 11, 9, 50];
const list = (words: string[]) => words.join(", ").replace(/, ([^,]*)$/, " and $1");

/** The rows under the headings. A figure is "" when we don't know it for anything in the meal, and Notes says what a figure leaves out. */
export function planRows(w: PlannedWeek): (string | number)[][] {
  const doubles = batches(w.meals, w.menu);
  const { items } = w.pricing;
  return weekDays(w.week).flatMap((date) => SLOTS.flatMap((slot) => {
    const recipe = w.menu.get(w.meals.find((m) => m.date === date && m.slot === slot)?.recipeId ?? "");
    if (!recipe) return [];
    const ids = Object.keys(recipe.uses);
    const name = (id: string) => ingredient(id, items).name;
    const unknown = noNutrition(recipe, items);
    // items the owner added have calories and protein, but not these
    const noMacros = ids.filter((id) => !unknown.includes(id) && ingredient(id, items).carbs === undefined);
    const n = nutrition([recipe], items, w.size);
    const batch = doubles.get(mealKey({ date, slot }));
    const known = unknown.length < ids.length;
    const macros = unknown.length + noMacros.length < ids.length;
    const notes = [
      batch?.from && `Leftovers from ${dayName(batch.from)}`,
      batch?.feeds && `Cook extra for ${list(batch.feeds.map(dayName))}`,
      unknown.length && `Nutrition doesn't count ${list(unknown.map(name))}`,
      noMacros.length && `Carbs and fat don't count ${list(noMacros.map(name))}`,
    ].filter(Boolean).join(". ");
    return [[dayName(date), slot[0].toUpperCase() + slot.slice(1), recipe.name,
      known ? n.kcal : "", known ? n.protein : "", macros ? n.carbs : "", macros ? n.fat : "", notes]];
  }));
}

const SHEET = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";
export const XLSX = `${TYPE}.sheet`;

const cell = (v: string | number, ref: string, style: number) => v === "" ? ""
  : typeof v === "number" ? `<c r="${ref}" s="${style}"><v>${v}</v></c>`
  // always text, so a name starting with = is never run as a formula
  : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;

export function planWorkbook(rows: (string | number)[][]) {
  const data = [PLAN_COLUMNS, ...rows].map((row, y) =>
    `<row r="${y + 1}">${row.map((v, x) => cell(v, `${String.fromCharCode(65 + x)}${y + 1}`, y ? 0 : 1)).join("")}</row>`).join("");
  return zipXml({
    "[Content_Types].xml": `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPE}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`,
    "_rels/.rels": `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${HEAD}<workbook xmlns="${SHEET}" xmlns:r="${OFFICE}"><sheets><sheet name="Meal plan" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`,
    // style 1 is the bold headings
    "xl/styles.xml": `${HEAD}<styleSheet xmlns="${SHEET}"><fonts count="2"><font><sz val="12"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="12"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    "xl/worksheets/sheet1.xml": `${HEAD}<worksheet xmlns="${SHEET}"><cols>${WIDTHS.map((n, i) => `<col min="${i + 1}" max="${i + 1}" width="${n}" customWidth="1"/>`).join("")}</cols><sheetData>${data}</sheetData></worksheet>`,
  });
}
