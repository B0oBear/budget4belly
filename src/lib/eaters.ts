// Who the food is for, and how big their portions are. Shared by server functions and pages, so no server imports here.
import { UserError } from "./userError";

export type Kind = "woman" | "man" | "other";
export type Aim = "maintain" | "lose" | "gain";
/** One person being fed. `kcal` is a daily goal they typed; null follows the guide for their kind and aim. */
export type Eater = { name: string; kind: Kind; aim: Aim; kcal: number | null };

export const KINDS: Record<Kind, string> = { woman: "Woman", man: "Man", other: "Child or not saying" };
export const AIMS: Record<Aim, string> = { maintain: "Maintain weight", lose: "Lose weight", gain: "Gain weight" };
/** NHS guides: 2,000 and 2,500 kcal a day to stay the same, about 600 fewer to lose weight, 300 to 500 more to gain it. */
const STAY: Record<Kind, number> = { woman: 2000, man: 2500, other: 2000 };
const CHANGE: Record<Aim, number> = { maintain: 0, lose: -600, gain: 400 };
/** Only an adult's goal can follow the guide for losing or gaining: anyone else's has to be typed. */
export const guideKcal = (kind: Kind, aim: Aim) => STAY[kind] + (kind === "other" ? 0 : CHANGE[aim]);
export const kcalOf = (e: Eater) => e.kcal ?? guideKcal(e.kind, e.aim);

export const MAX_EATERS = 12;
export const MAX_KCAL = 5000;
/** Lower goals than these need a doctor's advice. Young children eat less than an adult ever should. */
export const minKcal = (kind: Kind) => (kind === "other" ? 800 : 1200);

export const newEater = (): Eater => ({ name: "", kind: "other", aim: "maintain", kcal: null });
/** Everyone being fed. People who haven't said who they are count as `people` adults on the 2,000 guide. */
export const eatersOf = (s: { people: number; eaters: Eater[] | null }): Eater[] =>
  s.eaters?.length ? s.eaters : Array.from({ length: s.people }, newEater);
export const eaterName = (e: Eater, i: number) => e.name || `Person ${i + 1}`;

/** What one portion of each meal and a snack come to over a day: our recipes were written for a 1,500 kcal plan. */
export const DAY_KCAL = 1650;
/** How many of a recipe's portions one person needs to reach their goal. */
export const portionOf = (e: Eater) => kcalOf(e) / DAY_KCAL;

export type Household = { eaters: Eater[]; people: number; /** the average goal */ kcal: number; /** the average person's portion, against a recipe's */ size: number };
export function householdOf(s: { people: number; eaters: Eater[] | null }): Household {
  const eaters = eatersOf(s);
  const kcal = eaters.reduce((n, e) => n + kcalOf(e), 0) / eaters.length;
  return { eaters, people: eaters.length, kcal, size: kcal / DAY_KCAL };
}

/** Checks what the form sent. Throws a message fit to show. */
export function checkEaters(v: unknown): Eater[] {
  if (!Array.isArray(v) || !v.length || v.length > MAX_EATERS) throw new UserError(`Add between 1 and ${MAX_EATERS} people`);
  return v.map((x: Partial<Record<keyof Eater, unknown>> | null, i) => {
    const name = typeof x?.name === "string" ? x.name.trim() : "";
    const who = name || `person ${i + 1}`;
    if (name.length > 40) throw new UserError("Use a shorter name, up to 40 characters");
    if (!Object.hasOwn(KINDS, String(x?.kind))) throw new UserError(`Check who ${who} is`);
    if (!Object.hasOwn(AIMS, String(x?.aim))) throw new UserError(`Check the goal for ${who}`);
    const kind = x!.kind as Kind;
    const kcal = x!.kcal ?? null;
    if (kcal !== null && (typeof kcal !== "number" || !Number.isInteger(kcal) || kcal < minKcal(kind) || kcal > MAX_KCAL)) {
      throw new UserError(`Daily calories for ${who} should be a whole number from ${minKcal(kind)} to ${MAX_KCAL}`);
    }
    return { name, kind, aim: kind === "other" ? "maintain" : (x!.aim as Aim), kcal };
  });
}
