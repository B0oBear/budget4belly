import { redirect } from "@tanstack/react-router";
import { getPlanner } from "../server/planner";

/** Loader for the planner pages: a new account fills in the food form, then the money one, first. */
export async function loadPlanner(q: { week?: string; month?: string } = {}) {
  const d = await getPlanner({ data: q });
  if (!d.needs) throw redirect({ to: "/food" });
  if (!d.settings) throw redirect({ to: "/setup" });
  return { ...d, needs: d.needs, settings: d.settings };
}
