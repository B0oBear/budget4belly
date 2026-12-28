import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Mode, THEMES } from "../src/lib/themes.ts";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const TOKENS = ["bg", "surface", "text", "muted", "border", "outline", "accent", "on-accent", "link", "track"];

function colours(mode: Mode, id: string) {
  const rule = css.match(new RegExp(`^(?::root, )?\\[data-${mode}="${id}"\\] \\{(.*)\\}`, "m"));
  assert.ok(rule, `${id} has no colours in styles.css`);
  return Object.fromEntries([...rule[1].matchAll(/--[ld]-([a-z-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** One side of a light-dark() colour every theme shares. */
function shared(name: string, mode: Mode) {
  const m = css.match(new RegExp(`--${name}: light-dark\\((#[0-9a-f]{6}), (#[0-9a-f]{6})\\)`));
  assert.ok(m, `--${name} not found`);
  return m[mode === "light" ? 1 : 2];
}

for (const mode of ["light", "dark"] as const) {
  for (const { id, name } of THEMES[mode]) {
    test(`${name} has every colour, and its text is readable`, () => {
      const c = colours(mode, id);
      assert.deepEqual(Object.keys(c), TOKENS);
      const texts = { text: c.text, muted: c.muted, link: c.link, over: shared("over", mode), under: shared("under", mode) };
      for (const [t, colour] of Object.entries(texts)) {
        for (const on of ["bg", "surface", "track"]) assert.ok(contrast(colour, c[on]) >= 4.5, `${t} on ${on}: ${contrast(colour, c[on]).toFixed(2)}`);
      }
      assert.ok(contrast(c["on-accent"], c.accent) >= 4.5, "button text");
    });
  }
}
