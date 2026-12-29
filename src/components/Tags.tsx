import { useState } from "react";
import { allTags, checkTags, TAG_LIMITS, type Tags } from "../lib/tags";
import { setTags } from "../server/planner";
import { ErrorLine, useRun } from "./ui";

/** One meal's tags, to add and take off. Each change saves straight away. */
export function TagEditor({ recipeId, name, tags }: { recipeId: string; name: string; tags: Tags }) {
  const { run, busy, error } = useRun();
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const mine = tags[recipeId] ?? [];
  const known = allTags(tags);
  const save = (next: string[]) => run(() => setTags({ data: { recipeId, tags: next } }));
  async function add() {
    let next: string[];
    try {
      next = checkTags([...mine, text], known);
    } catch (e) {
      return setWrong(e instanceof Error ? e.message : String(e));
    }
    setWrong(null);
    if (await save(next)) setText("");
  }
  return (
    <div className="tag-editor">
      {mine.length > 0 && (
        <ul className="tags">
          {mine.map((t) => <li key={t}>{t}<button type="button" className="link" disabled={busy} aria-label={`Take the tag ${t} off ${name}`} onClick={() => save(mine.filter((x) => x !== t))}>Remove</button></li>)}
        </ul>
      )}
      <form className="row" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={TAG_LIMITS.length} list="known-tags" aria-label={`Add a tag to ${name}`} placeholder="Nan's Fave" />
        <datalist id="known-tags">{known.filter((t) => !mine.includes(t)).map((t) => <option key={t} value={t} />)}</datalist>
        <button className="secondary" disabled={busy || !text.trim()}>Add tag</button>
      </form>
      <ErrorLine error={wrong ?? error} />
    </div>
  );
}
