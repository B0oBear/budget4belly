// Everything the database keeps about one person: what deleting their account removes, and what their download has in it.
// No Cresslet bindings here, so tests can import it: `orm` comes in from the caller.
import { and, eq, exists, inArray, or, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { CURRENCIES, ingredient, isCustom, INGREDIENTS, RECIPES, type Currency } from "../lib/food";
import { ALLERGIES, DIETS, INTOLERANCES } from "../lib/needs";
import { titleCase } from "../lib/titleCase";
import type { orm as Orm } from "./db.server";
import {
  billChanges, bills, expenses, foodNeeds, items, kitchen, kitchenLog, marks, meals, prices, products, ratings, recipeAdditions, recipeExchanges, recipes, recipeTags, savings, settings, stock, todos, users, weekBudgets,
} from "./schema";

/** Every table with a row for each person in it, by its heading in the download. A new one has to be added here or tests/personal.test.ts fails. `users` is handled by itself. */
export const PERSONAL = {
  settings, foodNeeds, weekBudgets, regularPayments: bills, regularPaymentChanges: billChanges, expenses, savings, plannedMeals: meals, recipes, ratings, tags: recipeTags,
  swappedIngredients: recipeExchanges, addedIngredients: recipeAdditions, shoppingTicks: marks, leftovers: stock, kitchen, kitchenChanges: kitchenLog, prices, extraShopping: todos,
};
/** The ones that name a recipe, which can be somebody else's. */
const WITH_RECIPE = [meals, ratings, recipeTags, recipeExchanges, recipeAdditions];

/**
 * The writes that delete an account, for one `orm.batch`. They do nothing if `sessionsFrom` has moved, because the password that was checked isn't theirs any more, and
 * the last one gives back a row if it worked. `limits` is what the keys of their attempt counters start with (`accountLimits` in auth.server.ts).
 */
export function erase(orm: typeof Orm, { id, sessionsFrom, limits }: { id: number; sessionsFrom: number; limits: string[] }) {
  const them = and(eq(users.id, id), eq(users.sessionsFrom, sessionsFrom));
  const still = exists(orm.select({ id: users.id }).from(users).where(them));
  const theirRecipes = sql`(select 'own-' || r.id from ${recipes} r where r.user_id = ${id})`;
  const starts = [`undo:${id}:`, `sessions:${id}:`, ...limits];
  const [first, ...rest]: BatchItem<"sqlite">[] = [
    // SQLite can give a deleted recipe's id to the next one, so nobody else's rows may still name it (as in deleteRecipe)
    ...WITH_RECIPE.map((t) => orm.delete(t).where(and(still, sql`${t.recipeId} in ${theirRecipes}`))),
    ...Object.values(PERSONAL).map((t) => orm.delete(t).where(and(still, eq(t.userId, id)))),
    // kv is a table in the same database, so this lands with the rest. kv.list stops at 1,000, and a session's own key doesn't say whose it is (ones from before sessions.server.ts have no other)
    orm.run(sql`delete from _cresslet_kv where ${still} and (${or(
      sql`key like 'session:%' and json_extract(value, '$.userId') = ${id}`,
      ...starts.map((s) => sql`substr(key, 1, ${s.length}) = ${s}`),
    )})`),
  ];
  return [first, ...rest, orm.delete(users).where(them).returning({ id: users.id })] as const;
}

/** Columns kept in pence or cents. */
const MONEY = new Set(["amount", "price", "worth", "min", "max", "weeklyFood", "weeklyFoodMin", "monthlyFood", "monthlyFoodMin", "monthlyIncome", "monthlySaving", "goalTarget"]);
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const when = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

/**
 * What someone has given us, for their download. Never add a password, code or session to it, hashed or not: `account` lists what it takes from `users`.
 * `ownerId` is for the names of the owner's recipes, which everyone can plan.
 */
export async function readPersonal(orm: typeof Orm, id: number, ownerId: number | null, now = Date.now()) {
  const kinds = Object.keys(PERSONAL) as (keyof typeof PERSONAL)[];
  const reads = kinds.map((k) => orm.select().from(PERSONAL[k]).where(eq(PERSONAL[k].userId, id)));
  // together, so a change made meanwhile is in all of it or none
  const [[account], recipeNames, itemNames, ...rows] = (await orm.batch([
    orm.select({ name: users.name, email: users.email, joined: users.createdAt, recoveryCodeMade: users.recoveryAt }).from(users).where(eq(users.id, id)),
    orm.select({ id: recipes.id, name: recipes.name }).from(recipes).where(inArray(recipes.userId, [id, ownerId ?? id])),
    orm.select({ id: items.id, name: items.name }).from(items),
    ...reads,
  ])) as [{ name: string; email: string; joined: number; recoveryCodeMade: number | null }[], { id: number; name: string }[], { id: string; name: string }[], ...Record<string, unknown>[][]];
  if (!account) return null;
  const all = Object.fromEntries(kinds.map((k, i) => [k, rows[i]]));

  const names = new Map([...RECIPES.map((x) => [x.id, x.name] as const), ...recipeNames.map((x) => [`own-${x.id}`, titleCase(x.name)] as const), ...itemNames.map((x) => [x.id, x.name] as const)]);
  const picked = JSON.stringify(rows.flat().flatMap((r) => [r.item, r.instead]).flatMap((x) => (typeof x === "string" && x.startsWith("shop-") ? Number(x.slice(5)) : [])));
  for (const p of await orm.select({ id: products.id, name: products.name }).from(products).where(sql`${products.id} in (select value from json_each(${picked}))`)) names.set(`shop-${p.id}`, p.name);
  const food = (x: string) => (Object.hasOwn(INGREDIENTS, x) || isCustom(x) ? ingredient(x, {}).name : names.get(x) ?? x);
  const payments = new Map((all.regularPayments as { id: number; name: string }[]).map((b) => [b.id, b.name]));
  const label = (options: { id: string; label: string }[]) => (x: string) => options.find((o) => o.id === x)?.label ?? x;

  const readable = (kind: string, [key, v]: [string, unknown]): [string, unknown][] => {
    // two payments can have the same name, so they keep their numbers
    if (key === "id" && kind === "regularPayments") return [["number", v]];
    if (key === "userId" || key === "id") return [];
    if (key === "billId") return [["paymentNumber", v], ["payment", payments.get(v as number) ?? v]];
    if (key === "recipeId") return [["recipe", names.get(v as string) ?? v]];
    if (key === "createdAt") return [["added", when(v as number)]];
    if (key === "weekStart") return [["weekStart", DAYS[v as number]]];
    // not a food we know, so its name says it all
    if (key === "item" && v === null) return [];
    if (key === "low") return [["remindWhenDownTo", v]];
    if (key === "lasts") return [["remindAfterDays", v]];
    if (key === "counted") return [["lastCounted", v]];
    if (key === "hints") return [["suggestReminders", v]];
    if (key === "away") return [["putInKitchen", v]];
    // what it took has our own numbers in it
    if (key === "cooked") return [["cooked", v !== null]];
    if (key === "since") return [["lastToppedUp", v]];
    if (key === "item") return [["ingredient", food(v as string)]];
    if (key === "instead") return [["instead", v === "" ? "(left out)" : food(v as string)]];
    if (kind === "foodNeeds" && key === "diet") return [[key, label(DIETS)(v as string)]];
    if (key === "allergies") return [[key, (v as string[]).map(label(ALLERGIES))]];
    if (key === "intolerances") return [["intolerancesAndConditions", (v as string[]).map(label(INTOLERANCES))]];
    if (key === "avoid") return [["foodsToLeaveOut", (v as string[]).map(food)]];
    if (MONEY.has(key) && typeof v === "number") return [[key, v / 100]];
    return [[key, v]];
  };
  const currency = (all.settings as { currency: Currency }[])[0]?.currency ?? "GBP";
  return {
    about: `What you've told Budget for Your Belly. It leaves out your password and codes, which are only stored scrambled, when you signed in, counts of attempts, and things you deleted in the last few minutes. Money is in ${CURRENCIES[currency].label}. A "week" is the date of the Monday it's stored under, whatever day your weeks start on.`,
    downloaded: when(now),
    account: { ...account, joined: when(account.joined), recoveryCodeMade: when(account.recoveryCodeMade) },
    ...Object.fromEntries(kinds.map((k) => [k, all[k].map((r) => Object.fromEntries(Object.entries(r).flatMap((e) => readable(k, e))))])),
  };
}
