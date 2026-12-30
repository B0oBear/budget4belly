import { useState } from "react";
import type { PlannedWeek } from "../lib/advice";
import { download } from "../lib/download";
import { ErrorLine } from "./ui";

/** Takes the week's meals out of the app as an Excel workbook. */
export function DownloadPlan({ w }: { w: PlannedWeek }) {
  const [done, setDone] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setDone("");
    setError(null);
    try {
      const { planRows, planWorkbook, XLSX } = await import("../lib/mealPlanFile");
      download(planWorkbook(planRows(w)), XLSX, `meal-plan-${w.week}.xlsx`);
      setDone("Meal plan downloaded.");
    } catch {
      setError("We couldn't make the file. Check your connection and try again.");
    }
  }

  return (
    <div className="stack">
      <div className="row"><button type="button" className="secondary" onClick={go}>Download as Excel</button></div>
      <ErrorLine error={error} />
      <p role="status" className="says">{done}</p>
    </div>
  );
}
