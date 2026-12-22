import { Link } from "@tanstack/react-router";
import { addDays, shortDate, weekOf } from "../lib/plan";

export function WeekNav({ week, today, to }: { week: string; today: string; to: "/meals" | "/shopping" }) {
  const current = weekOf(today);
  return (
    <div className="weeknav">
      <Link to={to} search={{ week: addDays(week, -7) }}>Previous</Link>
      <strong>{shortDate(week)} to {shortDate(addDays(week, 6))}</strong>
      <Link to={to} search={{ week: addDays(week, 7) }}>Next</Link>
      {week !== current && <Link to={to} search={{}}>Back to this week</Link>}
    </div>
  );
}

export const weekSearch = (s: Record<string, unknown>): { week?: string } => (typeof s.week === "string" ? { week: s.week } : {});
