import { AIMS, eaterName, guideKcal, KINDS, MAX_EATERS, MAX_KCAL, minKcal, newEater, type Aim, type Eater, type Kind } from "../lib/eaters";

/** Who they're feeding, with each person's daily calories. */
export function EatersFields({ value, onChange }: { value: Eater[]; onChange: (v: Eater[]) => void }) {
  const set = (i: number, change: Partial<Eater>) => onChange(value.map((e, n) => (n === i ? { ...e, ...change } : e)));
  return (
    <fieldset className="card form">
      <legend>Who you're feeding</legend>
      <p className="muted">Portions and the shopping list are sized for everyone's daily calories. We start from the NHS guide: 2,000 a day for women and 2,500 for men, less to lose weight and more to gain it.</p>
      {value.map((e, i) => (
        <div key={i} className="eater" role="group" aria-label={eaterName(e, i)}>
          <div className="split">
            <strong>{eaterName(e, i)}</strong>
            {value.length > 1 && <button type="button" className="link quiet" onClick={() => onChange(value.filter((_, n) => n !== i))} aria-label={`Take ${eaterName(e, i)} off`}>Take off</button>}
          </div>
          <div className="fields">
            <label>Name (optional)<input maxLength={40} value={e.name} onChange={(x) => set(i, { name: x.target.value })} /></label>
            <label>
              Who they are
              <select value={e.kind} onChange={(x) => set(i, { kind: x.target.value as Kind, aim: x.target.value === "other" ? "maintain" : e.aim })}>
                {(Object.keys(KINDS) as Kind[]).map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}
              </select>
            </label>
            {e.kind !== "other" && (
              <label>
                Goal
                <select value={e.aim} onChange={(x) => set(i, { aim: x.target.value as Aim })}>
                  {(Object.keys(AIMS) as Aim[]).map((a) => <option key={a} value={a}>{AIMS[a]}</option>)}
                </select>
              </label>
            )}
            <label>
              Calories a day
              <input
                type="number" inputMode="numeric" min={minKcal(e.kind)} max={MAX_KCAL} step={1} placeholder={String(guideKcal(e.kind, e.aim))}
                value={e.kcal ?? ""} onChange={(x) => set(i, { kcal: x.target.value ? Number(x.target.value) : null })}
              />
            </label>
          </div>
          <small>{e.kcal ? "Their own goal." : `Leave calories blank to use ${guideKcal(e.kind, e.aim).toLocaleString("en-GB")}.`}{e.kind === "other" && " Children's needs depend on their age, so type theirs if you know it."}</small>
        </div>
      ))}
      {value.length < MAX_EATERS && <div><button type="button" className="secondary small" onClick={() => onChange([...value, newEater()])}>Add a person</button></div>}
      <p className="muted small">These are guides for most adults, not medical advice. Talk to a GP or dietitian first if you're pregnant, under 18, or have a health condition or a history of eating problems.</p>
    </fieldset>
  );
}
