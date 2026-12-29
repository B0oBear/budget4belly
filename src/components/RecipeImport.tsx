import { useState } from "react";
import { readMealFile, type Imported } from "../lib/importMeals";
import type { OwnRecipe } from "../lib/recipes";
import { importRecipes } from "../server/planner";
import { ErrorLine, useRun } from "./ui";

/** Adds many recipes from a filled-in template: download, fill in, choose the file, look it over, save. */
export function RecipeImport({ own, onDone }: { own: OwnRecipe[]; onDone: () => void }) {
  const { run, busy, error } = useRun();
  const [read, setRead] = useState<Imported | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const has = (name: string) => own.some((x) => x.name.toLowerCase() === name.toLowerCase());

  async function onFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setRead(null);
    setWrong(null);
    try {
      setRead(await readMealFile(file));
    } catch (e) {
      setWrong(e instanceof Error ? e.message : String(e));
    }
    // so choosing the same file again, once it's fixed, is noticed
    input.value = "";
  }

  return (
    <div className="stack">
      <section className="card">
        <h2>1. Fill in a template</h2>
        <p>Both have an example to follow, and room for as many meals, ingredients and steps as you need.</p>
        <div className="row">
          <a className="button secondary" href="/meal-template.xlsx" download>Excel template</a>
          <a className="button secondary" href="/meal-template.txt" download>Text template</a>
        </div>
      </section>
      <section className="card form">
        <h2>2. Choose your file</h2>
        <label>Your filled-in template (.xlsx or .txt)
          <input type="file" accept=".xlsx,.txt" onChange={(e) => onFile(e.currentTarget)} />
        </label>
        <ErrorLine error={wrong} />
      </section>
      {read && (
        <section className="card" aria-live="polite">
          <h2>3. Check and save</h2>
          {read.problems.length > 0 && (
            <div className="note">
              <strong>{read.problems.length === 1 ? "One meal needs fixing" : `${read.problems.length} meals need fixing`}</strong>
              <ul className="plain">
                {read.problems.map((p) => <li key={p.meal}>{p.meal}<ul className="plain">{p.messages.map((m) => <li key={m}>{m}</li>)}</ul></li>)}
              </ul>
              <p>Correct {read.problems.length === 1 ? "it" : "them"} in your file and choose it again{read.meals.length > 0 && ", or save the rest now"}.</p>
            </div>
          )}
          {read.meals.length > 0 && (
            <>
              <ul className="lines">
                {read.meals.map((m) => (
                  <li key={m.name}>
                    <span>{m.name}<small>{m.slot}, {m.category && `${m.category}, `}serves {m.servings}, {m.ingredients.length} {m.ingredients.length === 1 ? "ingredient" : "ingredients"}, {m.steps.length} {m.steps.length === 1 ? "step" : "steps"}</small></span>
                    {has(m.name) && <span className="muted">Replaces yours</span>}
                  </li>
                ))}
              </ul>
              <ErrorLine error={error} />
              <div><button disabled={busy} onClick={async () => { if (await run(() => importRecipes({ data: { recipes: read.meals } }))) onDone(); }}>
                {busy ? "Saving…" : `Save ${read.meals.length} ${read.meals.length === 1 ? "meal" : "meals"}`}
              </button></div>
            </>
          )}
        </section>
      )}
      <div><button className="secondary" onClick={onDone}>Cancel</button></div>
    </div>
  );
}
