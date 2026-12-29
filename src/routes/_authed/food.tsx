import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ErrorLine, useRun } from "../../components/ui";
import { SLOTS } from "../../lib/food";
import { ALLERGIES, DIETS, FOODS, INTOLERANCES, menuFor, type Diet, type FoodNeeds } from "../../lib/needs";
import { askPlanner } from "../../lib/load";
import { saveFood } from "../../server/planner";

export const Route = createFileRoute("/_authed/food")({
  loader: ({ context }) => askPlanner(context.user.id),
  head: () => ({ meta: [{ title: "Your food needs | Budget for Your Belly" }] }),
  component: Food,
});

type Pick = { id: string; label: string; hint?: string };

/** Tick boxes that need an answer: at least one option, or "None". `null` is not answered yet. */
function Group(props: { legend: string; none: string; options: Pick[]; value: string[] | null; onChange: (v: string[] | null) => void }) {
  const { value, onChange } = props;
  const toggle = (id: string) => {
    const next = value?.includes(id) ? value.filter((x) => x !== id) : [...(value ?? []), id];
    onChange(next.length ? next : null);
  };
  return (
    <fieldset className="card">
      <legend>{props.legend}</legend>
      <div className="choices">
        <label className="choice wide">
          <input type="checkbox" checked={value?.length === 0} onChange={() => onChange(value?.length === 0 ? null : [])} />
          <span>{props.none}</span>
        </label>
        {props.options.map((o) => (
          <label key={o.id} className="choice">
            <input type="checkbox" checked={!!value?.includes(o.id)} onChange={() => toggle(o.id)} />
            <span>{o.label}{o.hint && <small>{o.hint}</small>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Food() {
  const { needs, settings, own, items, exchanges } = Route.useLoaderData();
  const router = useRouter();
  const { run, busy, error } = useRun();
  const [missing, setMissing] = useState<string | null>(null);
  const [diet, setDiet] = useState<Diet | null>(needs?.diet ?? null);
  const [allergies, setAllergies] = useState<string[] | null>(needs?.allergies ?? null);
  const [intolerances, setIntolerances] = useState<string[] | null>(needs?.intolerances ?? null);
  const [avoid, setAvoid] = useState<string[]>(needs?.avoid ?? []);

  const draft: FoodNeeds = { diet: diet ?? "any", allergies: allergies ?? [], intolerances: intolerances ?? [], avoid };
  const menu = [...menuFor(draft, own, items, exchanges).values()];
  const counts = SLOTS.map((slot) => ({ slot, n: menu.filter((x) => x.slot === slot).length }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!allergies) return setMissing("Tick your food allergies, or \"No food allergies\".");
    if (!intolerances) return setMissing("Tick your intolerances or conditions, or \"None of these\".");
    if (!diet) return setMissing("Choose a diet, or \"No particular diet\".");
    setMissing(null);
    if (await run(() => saveFood({ data: draft }))) await router.navigate({ to: settings ? "/meals" : "/setup" });
  }

  return (
    <main className="page medium">
      <h1>{needs ? "Your food needs" : "What can you eat?"}</h1>
      <p>Answer for everyone you'll be cooking for. We only use this to choose your meals, and you can change it at any time.
        Allergies, intolerances and diet each need an answer.</p>
      <form className="stack" onSubmit={onSubmit}>
        <Group legend="Food allergies" none="No food allergies" options={ALLERGIES} value={allergies} onChange={setAllergies} />
        <Group legend="Intolerances and conditions" none="None of these" options={INTOLERANCES} value={intolerances} onChange={setIntolerances} />
        <fieldset className="card">
          <legend>Diet</legend>
          <div className="choices">
            {DIETS.map((o) => (
              <label key={o.id} className="choice">
                <input type="radio" name="diet" checked={diet === o.id} onChange={() => setDiet(o.id)} />
                <span>{o.label}{o.hint && <small>{o.hint}</small>}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <details className="card" open={avoid.length > 0 || undefined}>
          <summary>Any other foods to leave out? {avoid.length > 0 && `(${avoid.length})`}</summary>
          <p className="muted">For an allergy that isn't listed above, or food you just don't like. This is everything our recipes use.</p>
          <div className="choices">
            {FOODS.map((f) => (
              <label key={f.id} className="choice">
                <input type="checkbox" checked={avoid.includes(f.id)} onChange={() => setAvoid(avoid.includes(f.id) ? avoid.filter((x) => x !== f.id) : [...avoid, f.id])} />
                <span>{f.name}</span>
              </label>
            ))}
          </div>
        </details>
        <p className={counts.some((c) => c.n === 0) ? "error" : ""} aria-live="polite">
          That leaves {counts.map((c) => `${c.n} ${c.slot}${c.n === 1 ? "" : c.slot === "lunch" ? "es" : "s"}`).join(", ").replace(/, ([^,]*)$/, " and $1")} to plan with.
          {counts.some((c) => c.n === 0) && " You'll need your own ideas for any meal with none."}
          {counts.some((c) => c.n > 0 && c.n < 3) && " Expect some repeats."}
        </p>
        <p className="note">
          <strong>This isn't medical advice.</strong> We go by what products usually contain and can't check labels or cross-contamination in your
          kitchen, so always read the packet. Talk to a GP or dietitian before cutting out a food group, especially for a child. Read more from{" "}
          <a href="https://www.allergyuk.org/types-of-allergies/food-allergy/" target="_blank" rel="noreferrer">Allergy UK</a> and{" "}
          <a href="https://www.nhs.uk/conditions/food-intolerance/" target="_blank" rel="noreferrer">the NHS</a>.
        </p>
        <ErrorLine error={missing ?? error} />
        <button type="submit" disabled={busy}>{busy ? "Saving…" : needs ? "Save food needs" : "Save and continue"}</button>
        {needs && <p className="muted">Planned meals from this week on that no longer fit will come off your plan.</p>}
      </form>
    </main>
  );
}
