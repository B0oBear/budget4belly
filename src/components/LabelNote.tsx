import { mustCheckLabels, type FoodNeeds } from "../lib/needs";

export function LabelNote({ needs }: { needs: FoodNeeds }) {
  return mustCheckLabels(needs) ? <LabelWarning /> : null;
}

export const LabelWarning = () => (
  <p className="note">
    <strong>Check every label.</strong> We leave out foods that usually contain what you've told us about, but brands differ and
    recipes change. Look for "may contain" warnings too.
  </p>
);
