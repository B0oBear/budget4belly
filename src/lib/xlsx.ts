// Reads the cells of an .xlsx file in the browser. A workbook is a zip of XML files: this opens the few that hold text.
import { strFromU8, unzipSync } from "fflate";

export type Sheet = { name: string; /** By row number less one. Empty cells are "". A date is { date }. */ rows: Cell[][] };
export type Cell = string | number | { date: true };

const all = (node: Document | Element, tag: string) => [...node.getElementsByTagNameNS("*", tag)];
/** A string's text, without the phonetic hints some files carry. */
const textOf = (node: Element) => all(node, "t").filter((t) => t.parentElement?.localName !== "rPh").map((t) => t.textContent ?? "").join("");
const column = (ref: string) => [...ref.replace(/\d/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

export function readXlsx(bytes: Uint8Array): Sheet[] {
  const files = unzipSync(bytes, { filter: (f) => /^xl\/(workbook|styles|sharedStrings|worksheets\/[^/]+|_rels\/workbook\.xml)\.(xml|rels)$/i.test(f.name) && f.originalSize < 30_000_000 });
  const xml = (path: string) => (files[path] ? new DOMParser().parseFromString(strFromU8(files[path]), "application/xml") : null);
  const book = xml("xl/workbook.xml");
  const links = xml("xl/_rels/workbook.xml.rels");
  if (!book || !links) throw new Error("Not a workbook");
  const target = new Map(all(links, "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
  const strings = xml("xl/sharedStrings.xml");
  const shared = strings ? all(strings, "si").map(textOf) : [];

  // Excel turns a typed 1/2 into a date: a number whose cell style has a date format
  const styles = xml("xl/styles.xml");
  const custom = new Map((styles ? all(styles, "numFmt") : []).map((f) => [f.getAttribute("numFmtId"), f.getAttribute("formatCode") ?? ""]));
  const xfs = styles ? all(styles, "cellXfs")[0] : undefined;
  const isDate = (xfs ? all(xfs, "xf") : []).map((x) => {
    const id = x.getAttribute("numFmtId");
    return (Number(id) >= 14 && Number(id) <= 22) || /[dmy]/i.test((custom.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]/g, ""));
  });

  return all(book, "sheet").flatMap((s) => {
    const rel = target.get([...s.attributes].find((a) => a.localName === "id")?.value ?? "") ?? "";
    const doc = xml(rel.startsWith("/") ? rel.slice(1) : `xl/${rel}`);
    if (!doc) return [];
    const rows: Cell[][] = [];
    all(doc, "row").forEach((row, i) => {
      const cells: Cell[] = [];
      all(row, "c").forEach((c, j) => {
        const type = c.getAttribute("t");
        const v = all(c, "v")[0]?.textContent ?? "";
        const ref = c.getAttribute("r");
        cells[ref ? column(ref) : j] = type === "s" ? shared[Number(v)] ?? "" : type === "inlineStr" ? textOf(c)
          : type === "d" ? { date: true } : type || !v ? v : isDate[Number(c.getAttribute("s") ?? 0)] ? { date: true } : Number(v);
      });
      rows[Number(row.getAttribute("r") ?? i + 1) - 1] = Array.from(cells, (c) => c ?? "");
    });
    return [{ name: s.getAttribute("name") ?? "", rows: Array.from(rows, (r) => r ?? []) }];
  });
}
