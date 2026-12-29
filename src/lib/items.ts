// Items the owner adds to the shared list, for people to use in their own recipes. Checks for the form on /prices.
// Built-in ingredients (lib/food.ts) win when both have the same name, so adding one there later is safe.
import { AISLES, INGREDIENTS, type Item, type ItemDiet, type Level } from "./food";
import { ALLERGIES } from "./needs";
import { knownId, sameItem } from "./recipes";
import { UserError } from "./userError";

export const ITEM_AISLES = AISLES.slice(0, -1);
export const ITEM_DIETS: { id: ItemDiet; label: string }[] = [
  { id: "vegan", label: "Vegan: nothing from animals" },
  { id: "vegetarian", label: "Vegetarian, but not vegan" },
  { id: "fish", label: "Fish or seafood, but no meat" },
  { id: "meat", label: "Meat, poultry or anything made from them" },
];
/** Things some people can't have that aren't on every label. Left out of `levels` when the owner isn't sure. */
export const EXTRAS = [
  { id: "histamine", label: "Histamine" }, { id: "salicylates", label: "Salicylates" }, { id: "msg", label: "Monosodium glutamate (MSG)" },
  { id: "benzoates", label: "Benzoates" }, { id: "caffeine", label: "Caffeine" }, { id: "alcohol", label: "Alcohol" },
];

export type ItemInput = Omit<Item, "id" | "price">;
const LEVELS: unknown[] = ["no", "maybe", "yes"];

/** Checks an item from the form or a request. Throws a message fit to show. */
export function checkItem(d: unknown, others: Item[]): ItemInput {
  const x = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  const name = typeof x.name === "string" ? x.name.replace(/\s+/g, " ").trim() : "";
  if (!name) throw new UserError("Give the item a name");
  if (name.length > 60) throw new UserError("Keep the name under 60 characters");
  const builtIn = knownId(name, {});
  if (builtIn) throw new UserError(`"${name}" already counts as ${INGREDIENTS[builtIn].name}, which is built in. Use a more exact name`);
  if (others.some((o) => sameItem(o.name, name))) throw new UserError(`You've already added ${name}`);
  const num = (v: unknown, what: string, min: number, max: number, whole = true) => {
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max || (whole && !Number.isInteger(v))) throw new UserError(`Check the ${what}`);
    return v;
  };
  if (x.unit !== "g" && x.unit !== "ml" && x.unit !== "items") throw new UserError("Choose how the pack is measured");
  const pack = num(x.pack, "pack size", 1, 20_000);
  const each = x.unit === "items" ? num(x.each, "weight of one", 1, 5000) : null;
  if (typeof x.aisle !== "string" || !ITEM_AISLES.includes(x.aisle)) throw new UserError("Choose an aisle");
  const diet = ITEM_DIETS.find((o) => o.id === x.diet)?.id;
  if (!diet) throw new UserError("Choose who can eat it");

  const given = (x.levels && typeof x.levels === "object" ? x.levels : {}) as Record<string, unknown>;
  const levels: Item["levels"] = {};
  for (const { id, label } of ALLERGIES) {
    if (!LEVELS.includes(given[id])) throw new UserError(`Say whether it contains ${label.toLowerCase()}`);
    levels[id] = given[id] as Level;
  }
  for (const { id } of EXTRAS) if (LEVELS.includes(given[id])) levels[id] = given[id] as Level;
  const animal = { eggs: "eggs", milk: "milk", fish: "fish", crustaceans: "crustaceans", molluscs: "molluscs" };
  const seafood = ["fish", "crustaceans", "molluscs"];
  const wrong = Object.keys(animal).find((id) => levels[id] === "yes" && (diet === "vegan" || (diet === "vegetarian" && seafood.includes(id))));
  if (wrong) throw new UserError(`It can't be ${diet} and contain ${wrong}. Change one of them`);

  if ((x.kcal ?? null) === null !== ((x.protein ?? null) === null)) throw new UserError("Fill in both calories and protein, or neither");
  const hasNutrition = (x.kcal ?? null) !== null;
  return {
    name, pack, unit: x.unit, each, aisle: x.aisle, diet, levels, veg: x.veg === "v" ? "v" : "",
    kcal: hasNutrition ? num(x.kcal, "calories", 0, 5000, false) : 0, protein: hasNutrition ? num(x.protein, "protein", 0, 500, false) : 0, hasNutrition,
  };
}
