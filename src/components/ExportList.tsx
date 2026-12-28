import { useEffect, useState } from "react";
import { toText, type TakeAway } from "../lib/exportList";
import { ErrorLine } from "./ui";

function download(content: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // phones can ask before saving, so the file has to outlive the tap
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Takes the shopping list out of the app: a Word document, a text file, or straight into a phone's notes app. */
export function ExportList({ list, week }: { list: TakeAway; week: string }) {
  // the server can't know, so this is only right after the first paint
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  const [done, setDone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const file = `shopping-list-${week}`;

  async function go(action: () => unknown, says: string, failed: string) {
    setDone("");
    setError(null);
    try {
      await action();
      setDone(says);
    } catch (e) {
      // closing the share menu isn't a mistake
      if (!(e instanceof DOMException && e.name === "AbortError")) setError(failed);
    }
  }

  return (
    <details className="card">
      <summary>Export to…</summary>
      {list.aisles.length === 0 ? <p>There's nothing left to buy, so there's nothing to export.</p> : (
        <div className="stack">
          <p className="muted">This takes everything you still need to buy. Changes you make here later won't show in it.</p>
          <div className="row">
            <button type="button" className="secondary" onClick={() => go(async () => {
              const { toDocx } = await import("../lib/docx");
              download(toDocx(list), "application/vnd.openxmlformats-officedocument.wordprocessingml.document", `${file}.docx`);
            }, "Word document downloaded.", "We couldn't make the document. Check your connection and try again.")}>Word document</button>
            <button type="button" className="secondary" onClick={() => go(
              // the mark at the start tells older editors it's UTF-8, or £ comes out wrong
              () => download(`\uFEFF${toText(list).replace(/\n/g, "\r\n")}`, "text/plain;charset=utf-8", `${file}.txt`),
              "Text file downloaded.", "We couldn't make the text file. Try again.",
            )}>Text file</button>
            {canShare && <button type="button" className="secondary" onClick={() => go(() => navigator.share({ title: list.title, text: toText(list) }), "", "We couldn't open your device's share menu. Copy the list instead.")}>Phone notes app</button>}
            <button type="button" className="secondary" onClick={() => go(() => navigator.clipboard.writeText(toText(list)), "Copied. Paste it into any app.", "Your browser didn't let us copy the list. Download the text file instead.")}>Copy</button>
          </div>
          {canShare && <p className="muted">"Phone notes app" opens your device's share menu. Choose Notes, Keep or whichever app you use.</p>}
          <ErrorLine error={error} />
        </div>
      )}
      <p role="status" className="says">{done}</p>
    </details>
  );
}
