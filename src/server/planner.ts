// Planner server functions: food needs, settings, budget, savings, meals and shopping marks. All run as the signed-in user.
// Ones that change something use `changing`, and anything that can add rows saves them with `saveWithin` (limits.server.ts).
import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, exists, gte, isNotNull, isNull, like, lte, ne, sql, sum } from "drizzle-orm";
import { batches, leftovers, mealKey, shopByMonth } from "../lib/advice";
import type { BasePrice } from "../lib/basePrice";
import { byWeek, CATEGORIES_OF, REPEATS, type Bill, type BillChange, type BillKind, type Repeat } from "../lib/bills";
import type { FoodPeriod, MonthFood, WeekBudgets } from "../lib/budget";
import { budgetFor, shopInMonth } from "../lib/budget";
import { checkEaters, householdOf, type Eater } from "../lib/eaters";
import { inReach, isChoice, MAX_ADDED, MAX_AMOUNT, type Exchanges } from "../lib/exchanges";
import { baseId, CURRENCIES, INGREDIENTS, isIngredient, MERGED, RATINGS, packPrice, RECIPES, shoppingList, SLOTS, type Currency, type Items, type Ratings, type Slot, unpriced } from "../lib/food";
import { checkPlace, checkQty, foodOf, kitchenStock, type Kept, type KeptInput, placeFor, round, rowFor, takeFor } from "../lib/kitchen";
import { ALLERGIES, DIETS, FOODS, INTOLERANCES, menuFor, suits, type FoodNeeds } from "../lib/needs";
import { STORED } from "../lib/limits";
import { addDays, isDate, isMonth, type Lot, MONDAY, monthOf, pickMeals, shortDate, today, usable, weekFromKey, weekKey, weekMonths, weekOf, weeksIn, withLots, type Meal } from "../lib/plan";
import { checkRecipe, LIMITS, ownId, sharedPrices, toRecipe, type OwnRecipe, type RecipeInput } from "../lib/recipes";
import { allTags, checkTags, type Tags } from "../lib/tags";
import { titleCase } from "../lib/titleCase";
import { authed, authedAs } from "./auth";
import { ownerId, UserError } from "./auth.server";
import { getBasePrices } from "./basePrices";
import { pickedItems } from "./catalogue.server";
import { orm } from "./db.server";
import { keepForUndo } from "./undo.server";
import { getItems } from "./items";
import { dropOldLog, topUpRow } from "./kitchenLog.server";
import { changing } from "./limits";
import { saveWithin } from "./limits.server";
import { billChanges, bills, expenses, foodNeeds, kitchen, kitchenLog, marks, meals, prices, ratings, recipeAdditions, recipeExchanges, recipes, recipeTags, savings, settings, stock, todos, weekBudgets } from "./schema";

export const CATEGORIES = ["Groceries", "Eating out", "Transport", "Home", "Health", "Fun", "Other"];
/** `people` is how many `eaters` there are; they're null until someone has said who they're feeding (lib/eaters.ts). */
export type Settings = {
  currency: Currency; people: number; eaters: Eater[] | null; weeklyFood: number; weeklyFoodMin: number;
  foodPeriod: FoodPeriod; monthlyFood: number; monthlyFoodMin: number;
  monthlyIncome: number; monthlySaving: number; goalName: string; goalTarget: number;
  /** 0 is Sunday, 6 is Saturday. */
  weekStart: number;
};
type SavedSettings = Settings & { dayGuide: boolean };

const rec = (d: unknown) => (d && typeof d === "object" ? (d as Record<string, unknown>) : {});
const int = (v: unknown, name: string, min: number, max = 100_000_000) => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) throw new UserError(`Check the ${name}`);
  return v;
};
const text = (v: unknown, name: string, max: number, optional = false) => {
  const s = typeof v === "string" ? v.trim() : "";
  if ((!s && !optional) || s.length > max) throw new UserError(`Check the ${name}`);
  return s;
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], name: string) => {
  if (!list.includes(v as T)) throw new UserError(`Check the ${name}`);
  return v as T;
};
const date = (v: unknown) => {
  if (!isDate(v)) throw new UserError("Check the date");
  return v;
};
const rowId = (d: unknown) => ({ id: int(rec(d).id, "item", 1, Number.MAX_SAFE_INTEGER) });

const readSettings = async (userId: number) => {
  const row = await orm.select().from(settings).where(eq(settings.userId, userId)).get();
  return row ? { ...row, currency: row.currency as Currency } : null;
};
const readWeekStart = async (userId: number) =>
  (await orm.select({ start: settings.weekStart }).from(settings).where(eq(settings.userId, userId)).get())?.start ?? MONDAY;
/** The key that the user's week with `day` in it is stored under. */
const readWeekKey = async (userId: number, day: string) => weekKey(weekOf(day, await readWeekStart(userId)));
const readNeeds = async (userId: number) => {
  const row = await orm.select().from(foodNeeds).where(eq(foodNeeds.userId, userId)).get();
  if (!row) return null;
  const { userId: _, ...needs } = row;
  const all = needs as FoodNeeds;
  // ones saved before some items were merged: ruling out red onions now rules out onions
  return { ...all, avoid: [...new Set(all.avoid.map((id) => MERGED[id] ?? id))] };
};
const readOwn = async (userId: number): Promise<OwnRecipe[]> =>
  (await orm.select({
    id: recipes.id, name: recipes.name, slot: recipes.slot, servings: recipes.servings, portion: recipes.portion, mins: recipes.mins, category: recipes.category,
    ingredients: recipes.ingredients, steps: recipes.steps,
  }).from(recipes).where(eq(recipes.userId, userId)).orderBy(recipes.name))
    // for ones saved before checkRecipe did this
    .map((x) => ({ ...x, name: titleCase(x.name) }));
/** The recipes they added, and the owner's, which everyone gets. */
const readRecipes = async (userId: number): Promise<OwnRecipe[]> => {
  const owner = await ownerId();
  const [mine, shared] = await Promise.all([readOwn(userId), owner && owner !== userId ? readOwn(owner) : []]);
  return [...mine, ...shared.map((x) => ({ ...x, shared: true }))];
};
/** What the owner pays for ingredients only their recipes have, so others can plan those too. Shared prices are in pounds. */
const readSharedPrices = async (own: OwnRecipe[], items: Items): Promise<Record<string, BasePrice>> => {
  const owner = own.some((x) => x.shared) ? await ownerId() : null;
  if (!owner || ((await readSettings(owner))?.currency ?? "GBP") !== "GBP") return {};
  return sharedPrices(own, await readPrices(owner), items);
};
/** The owner's items and the exact products these recipes ask for, and what everything costs. */
const readFood = async (own: OwnRecipe[]) => {
  const mine = await getItems();
  const [base, shared, picks] = await Promise.all([
    getBasePrices(), readSharedPrices(own, mine), pickedItems(own.flatMap((x) => x.ingredients.flatMap((l) => l.product ?? [])), mine),
  ]);
  return { items: { ...mine, ...picks.items }, base: { ...shared, ...base, ...picks.base } };
};
/** What they can price or tick off (`inReach`). */
const readReach = async (userId: number) => {
  const [mine, own] = await Promise.all([getItems(), readRecipes(userId)]);
  const picks = await pickedItems(own.flatMap((x) => x.ingredients.flatMap((l) => l.product ?? [])), mine);
  return inReach(own, { ...mine, ...picks.items });
};
const canUse = async (userId: number, id: string) => Object.hasOwn(INGREDIENTS, id) || (await readReach(userId))(id);
/** Once they can't keep any more prices, forgets those for ingredients that are no longer in any recipe: no page shows them, so nobody could clear them. */
const dropOldPrices = async (userId: number) => {
  if ((await orm.$count(prices, eq(prices.userId, userId))) < STORED.prices.max) return;
  // in this order, and only while they're still what we read: another request can add a recipe and save a price for it meanwhile
  const had = await readPrices(userId);
  const can = await readReach(userId);
  const old = JSON.stringify(Object.fromEntries(Object.entries(had).filter(([id]) => !can(id))));
  await orm.delete(prices).where(and(eq(prices.userId, userId), sql`(${prices.item}, ${prices.price}) in (select key, value from json_each(${old}))`));
};
/** Takes planned meals that aren't on the menu, or are now for another time of day, off the plan from this week on. */
const pruneMeals = async (userId: number) => {
  const [needs, own, start, exchanges] = await Promise.all([readNeeds(userId), readRecipes(userId), readWeekStart(userId), readExchanges(userId)]);
  if (!needs) return;
  const { items } = await readFood(own);
  // one JSON parameter, because a long recipe list would run past SQLite's limit on them
  const ok = JSON.stringify([...menuFor(needs, own, items, exchanges).values()].map((x) => `${x.slot} ${x.id}`));
  await orm.delete(meals).where(and(
    eq(meals.userId, userId), gte(meals.date, weekOf(today(), start)),
    sql`${meals.slot} || ' ' || ${meals.recipeId} not in (select value from json_each(${ok}))`,
  ));
};
/** The same for everyone else who has planned a recipe someone added, after the owner changes theirs. */
const pruneOthers = async (me: number) => {
  const rows = await orm.selectDistinct({ id: meals.userId }).from(meals).where(and(ne(meals.userId, me), like(meals.recipeId, "own-%"), gte(meals.date, addDays(today(), -6))));
  for (const { id } of rows) await pruneMeals(id);
};
const readBudgets = async (userId: number, start: number): Promise<WeekBudgets> =>
  Object.fromEntries((await orm.select().from(weekBudgets).where(eq(weekBudgets.userId, userId))).map((b) => [weekFromKey(b.week, start), { min: b.min, max: b.max }]));
const readMeals = async (userId: number, wk: string) =>
  (await orm.select({ date: meals.date, slot: meals.slot, recipeId: meals.recipeId, leftover: meals.leftover, cooked: sql`${meals.cooked} is not null`.mapWith(Boolean) }).from(meals)
    .where(and(eq(meals.userId, userId), gte(meals.date, wk), lte(meals.date, addDays(wk, 6))))) as Meal[];
const readMarks = (userId: number, wk: string) =>
  orm.select({ item: marks.item, state: marks.state, away: marks.away }).from(marks).where(and(eq(marks.userId, userId), eq(marks.week, weekKey(wk))));
const readStock = async (userId: number, wk: string) =>
  Object.fromEntries((await orm.select({ item: stock.item, qty: stock.qty }).from(stock).where(and(eq(stock.userId, userId), eq(stock.week, weekKey(wk))))).map((x) => [x.item, x.qty]));
const readKitchen = async (userId: number): Promise<Kept[]> =>
  (await orm.select({
    id: kitchen.id, name: kitchen.name, item: kitchen.item, place: kitchen.place, qty: kitchen.qty, low: kitchen.low, lasts: kitchen.lasts, since: kitchen.since,
    counted: kitchen.counted, useBy: kitchen.useBy, price: kitchen.price, hints: kitchen.hints,
  }).from(kitchen).where(eq(kitchen.userId, userId)).orderBy(sql`lower(${kitchen.name})`)).map((k) => ({ ...k, item: k.item && (MERGED[k.item] ?? k.item) }));
const readPrices = async (userId: number) =>
  Object.fromEntries((await orm.select().from(prices).where(eq(prices.userId, userId))).map((p) => [p.item, p.price]));

const readBills = async (userId: number): Promise<Bill[]> => {
  const [rows, changes] = await Promise.all([
    orm.select().from(bills).where(eq(bills.userId, userId)).orderBy(desc(bills.amount)),
    orm.select().from(billChanges).where(eq(billChanges.userId, userId)),
  ]);
  return rows.map(({ userId: _, ...b }) => ({
    ...b, changes: changes.filter((c) => c.billId === b.id).map(({ kind, date, amount }) => ({ kind, date, amount })),
  }));
};
const readRatings = async (userId: number): Promise<Ratings> =>
  Object.fromEntries((await orm.select().from(ratings).where(eq(ratings.userId, userId))).map((r) => [r.recipeId, r.rating]));

const readExchanges = async (userId: number): Promise<Exchanges> => {
  const out: Exchanges = {};
  const [swapped, added] = await Promise.all([
    orm.select().from(recipeExchanges).where(eq(recipeExchanges.userId, userId)),
    orm.select().from(recipeAdditions).where(eq(recipeAdditions.userId, userId)),
  ]);
  for (const x of swapped) ((out[x.recipeId] ??= {}).swaps ??= {})[MERGED[x.item] ?? x.item] = MERGED[x.instead] ?? x.instead;
  for (const x of added) ((out[x.recipeId] ??= {}).added ??= {})[MERGED[x.item] ?? x.item] = x.qty;
  return out;
};

const readTags = async (userId: number): Promise<Tags> => {
  const out: Tags = {};
  for (const t of await orm.select().from(recipeTags).where(eq(recipeTags.userId, userId)).orderBy(recipeTags.tag)) (out[t.recipeId] ??= []).push(t.tag);
  return out;
};

const readSaved = async (userId: number) =>
  Number((await orm.select({ total: sum(savings.amount) }).from(savings).where(eq(savings.userId, userId)).get())?.total ?? 0);

/** Everything the pages show for one week and one month. */
export const getPlanner = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator((d: unknown) => {
    const x = rec(d);
    return { day: isDate(x.week) ? x.week : today(), month: isMonth(x.month) ? x.month : today().slice(0, 7) };
  })
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const set = await readSettings(me);
    const start = set?.weekStart ?? MONDAY;
    const week = weekOf(data.day, start);
    const spent = (from: string, to: string) =>
      orm.select({ id: expenses.id, date: expenses.date, category: expenses.category, note: expenses.note, amount: expenses.amount })
        .from(expenses).where(and(eq(expenses.userId, me), gte(expenses.date, from), lte(expenses.date, to)))
        .orderBy(desc(expenses.date), desc(expenses.id));
    const [needs, own, budgets, billRows, monthSpend, weekSpend, pots, saved, monthPots, mealRows, markRows, priceMap, stockMap, extras, ratingMap, tags, exchanges, atHome] = await Promise.all([
      readNeeds(me),
      readRecipes(me),
      readBudgets(me, start),
      readBills(me),
      spent(`${data.month}-01`, `${data.month}-31`),
      spent(week, addDays(week, 6)),
      orm.select({ id: savings.id, date: savings.date, amount: savings.amount, week: savings.week, note: savings.note }).from(savings)
        .where(eq(savings.userId, me)).orderBy(desc(savings.date), desc(savings.id)).limit(20),
      readSaved(me),
      orm.select({ amount: savings.amount, week: savings.week }).from(savings)
        .where(and(eq(savings.userId, me), gte(savings.date, `${data.month}-01`), lte(savings.date, `${data.month}-31`))),
      readMeals(me, week),
      readMarks(me, week),
      readPrices(me),
      readStock(me, week),
      orm.select({ id: todos.id, title: todos.title, done: todos.done, at: todos.createdAt, away: todos.away }).from(todos).where(eq(todos.userId, me)).orderBy(todos.createdAt),
      readRatings(me),
      readTags(me),
      readExchanges(me),
      readKitchen(me),
    ]);
    const [{ items, base }, banked] = await Promise.all([
      readFood(own),
      orm.select({ id: savings.id }).from(savings).where(and(eq(savings.userId, me), eq(savings.week, weekKey(week)))).get(),
    ]);
    return {
      userId: me, week, month: data.month, today: today(), thisWeek: weekOf(today(), start), needs, own, budgets, settings: set as SavedSettings | null,
      bills: billRows.filter((b) => b.kind === "cost"), incomes: billRows.filter((b) => b.kind === "income"), expenses: monthSpend,
      weekGroceries: weekSpend.filter((e) => e.category === "Groceries").reduce((n, e) => n + e.amount, 0),
      savings: pots, saved, weekBanked: !!banked, monthSavings: monthPots,
      meals: mealRows, marks: Object.fromEntries(markRows.map((m) => [m.item, m.state])), putAway: markRows.filter((m) => m.away).map((m) => m.item), prices: priceMap, base, items, stock: stockMap, extras, ratings: ratingMap, tags, exchanges, kitchen: atHome,
    };
  });

/** Saves the food form, and takes meals that no longer fit off the plan from this week on. */
export const saveFood = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown): FoodNeeds => {
    const x = rec(d);
    const ids = (v: unknown, options: { id: string }[], name: string) => {
      if (!Array.isArray(v) || !v.every((i) => options.some((o) => o.id === i))) throw new UserError(`Check the ${name}`);
      return [...new Set(v as string[])];
    };
    return {
      diet: oneOf(x.diet, DIETS.map((o) => o.id), "diet"),
      allergies: ids(x.allergies, ALLERGIES, "allergies"),
      intolerances: ids(x.intolerances, INTOLERANCES, "intolerances"),
      avoid: ids(x.avoid, FOODS, "foods to leave out"),
    };
  })
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    // in a batch, because an error from a write by itself has what they typed in it, and goes in the server's log
    await orm.batch([orm.insert(foodNeeds).values({ ...data, userId: me }).onConflictDoUpdate({ target: foodNeeds.userId, set: data })]);
    await pruneMeals(me);
  });

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Adds one of the user's own recipes, or changes it when `id` is set. */
export const saveRecipe = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ id: rec(d).id == null ? null : rowId(d).id, recipe: checkRecipe(rec(d).recipe) }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const { id, recipe } = data;
    const own = await readOwn(me);
    if (own.some((x) => x.id !== id && sameName(x.name, recipe.name))) throw new UserError(`You already have a recipe called ${recipe.name}`);
    if (id === null) {
      if (!context.user.owner && own.length >= LIMITS.recipes) throw new UserError(`You can keep up to ${LIMITS.recipes} recipes. Delete one to make room`);
      const add = orm.insert(recipes).values({ ...recipe, userId: me });
      await saveWithin(me, context.user.owner ? [] : "recipes", [add]);
    } else {
      await orm.update(recipes).set(recipe).where(and(eq(recipes.id, id), eq(recipes.userId, me)));
      await pruneMeals(me);
      if (context.user.owner) await pruneOthers(me);
    }
  });

/** Saves a file's worth of recipes, all or none. One with the name of a recipe they already have replaces it. */
export const importRecipes = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown): RecipeInput[] => {
    const list = rec(d).recipes;
    if (!Array.isArray(list) || !list.length || list.length > LIMITS.recipes) throw new UserError(`Import between 1 and ${LIMITS.recipes} meals at a time`);
    const checked = list.map(checkRecipe);
    if (new Set(checked.map((x) => x.name.toLowerCase())).size < checked.length) throw new UserError("Two meals in the file have the same name");
    return checked;
  })
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const own = await readOwn(me);
    const writes = data.map((recipe) => {
      const old = own.find((x) => sameName(x.name, recipe.name));
      return { old, write: old
        ? orm.update(recipes).set(recipe).where(and(eq(recipes.id, old.id), eq(recipes.userId, me)))
        : orm.insert(recipes).values({ ...recipe, userId: me }) };
    });
    const added = writes.filter((w) => !w.old).length;
    if (!context.user.owner && added && own.length + added > LIMITS.recipes) {
      throw new UserError(`You can keep up to ${LIMITS.recipes} recipes, and you have ${own.length}. Delete some or import fewer`);
    }
    await saveWithin(me, context.user.owner ? [] : "recipes", writes.map((w) => w.write));
    await pruneMeals(me);
    if (context.user.owner) await pruneOthers(me);
  });

const checkKnown = async (me: number, recipeId: string) => {
  if (!RECIPES.some((x) => x.id === recipeId) && !(await readRecipes(me)).some((x) => ownId(x.id) === recipeId)) throw new UserError("Unknown recipe");
};

/** Sets all of one meal's tags. */
export const setTags = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ recipeId: text(rec(d).recipeId, "meal", 60), tags: checkTags(rec(d).tags, []) }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const { recipeId } = data;
    await checkKnown(me, recipeId);
    const { [recipeId]: _, ...others } = await readTags(me);
    const tags = checkTags(data.tags, allTags(others));
    await saveWithin(me, "recipeTags", [
      orm.delete(recipeTags).where(and(eq(recipeTags.userId, me), eq(recipeTags.recipeId, recipeId))),
      ...tags.map((tag) => orm.insert(recipeTags).values({ userId: me, recipeId, tag })),
    ]);
  });

/** Rates a meal, or forgets its rating when `rating` is null. Meals already planned stay where they are. */
export const setRating = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const x = rec(d);
    return { recipeId: text(x.recipeId, "meal", 60), rating: x.rating === null ? null : oneOf(x.rating, RATINGS, "rating") };
  })
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const { recipeId, rating } = data;
    if (rating === null) {
      await orm.delete(ratings).where(and(eq(ratings.userId, me), eq(ratings.recipeId, recipeId)));
      return;
    }
    await checkKnown(me, recipeId);
    await saveWithin(me, "ratings", [orm.insert(ratings).values({ userId: me, recipeId, rating })
      .onConflictDoUpdate({ target: [ratings.userId, ratings.recipeId], set: { rating } })]);
  });

/** Swaps an ingredient in a recipe every time this user has it. `instead` is "" to leave it out, or null to go back to the recipe's own. */
export const setExchange = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const x = rec(d);
    return { recipeId: text(x.recipeId, "meal", 60), item: item(x.item), instead: x.instead === null ? null : x.instead === "" ? "" : item(x.instead) };
  })
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const { recipeId, item, instead } = data;
    const mine = and(eq(recipeExchanges.userId, me), eq(recipeExchanges.recipeId, recipeId), eq(recipeExchanges.item, item));
    if (instead === null || instead === item) await orm.delete(recipeExchanges).where(mine);
    else {
      const [needs, own, exchanges] = await Promise.all([readNeeds(me), readRecipes(me), readExchanges(me)]);
      const { items } = await readFood(own);
      const recipe = RECIPES.find((x) => x.id === recipeId) ?? own.filter((x) => ownId(x.id) === recipeId).map((x) => toRecipe(x, items))[0];
      const has = recipe && Object.keys(recipe.uses).map((id) => baseId(id, items));
      if (!needs || !has?.includes(item)) throw new UserError("That ingredient isn't in this recipe any more");
      if (instead && !isChoice(instead, items)) throw new UserError("Unknown item");
      if (instead && !suits(needs, items)(instead)) throw new UserError("That doesn't fit your food needs");
      const next = { ...exchanges[recipeId]?.swaps, [item]: instead };
      if (has.every((id) => next[id] === "")) throw new UserError("Keep at least one ingredient");
      await saveWithin(me, "recipeExchanges", [orm.insert(recipeExchanges).values({ userId: me, recipeId, item, instead })
        .onConflictDoUpdate({ target: [recipeExchanges.userId, recipeExchanges.recipeId, recipeExchanges.item], set: { instead } })]);
    }
    // going back can leave a recipe that no longer fits their food needs
    await pruneMeals(me);
  });

/** Adds a food to a recipe every time this user has it, or changes how much. `qty` is for one portion, or null to take it out again. */
export const setAddition = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const x = rec(d);
    if (x.qty !== null && !(typeof x.qty === "number" && x.qty > 0 && x.qty <= MAX_AMOUNT)) throw new UserError("Check the amount");
    return { recipeId: text(x.recipeId, "meal", 60), item: item(x.item), qty: x.qty as number | null };
  })
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const { recipeId, item, qty } = data;
    if (qty === null) {
      await orm.delete(recipeAdditions).where(and(eq(recipeAdditions.userId, me), eq(recipeAdditions.recipeId, recipeId), eq(recipeAdditions.item, item)));
      return;
    }
    await checkKnown(me, recipeId);
    const [needs, items, exchanges] = await Promise.all([readNeeds(me), getItems(), readExchanges(me)]);
    if (!isChoice(item, items)) throw new UserError("Unknown item");
    if (!needs || !suits(needs, items)(item)) throw new UserError("That doesn't fit your food needs");
    const added = Object.keys(exchanges[recipeId]?.added ?? {});
    if (!added.includes(item) && added.length >= MAX_ADDED) throw new UserError(`You can add up to ${MAX_ADDED} ingredients to a recipe`);
    await saveWithin(me, "recipeAdditions", [orm.insert(recipeAdditions).values({ userId: me, recipeId, item, qty })
      .onConflictDoUpdate({ target: [recipeAdditions.userId, recipeAdditions.recipeId, recipeAdditions.item], set: { qty } })]);
  });

/** Deletes a recipe with its ratings, tags and changed ingredients, and takes it off every plan. The owner's can be on anyone's. */
export const deleteRecipe = createServerFn({ method: "POST" })
  .middleware([changing]).validator(rowId)
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const gone = await orm.delete(recipes).where(and(eq(recipes.id, data.id), eq(recipes.userId, me))).returning({ id: recipes.id }).get();
    if (!gone) return;
    const recipeId = ownId(gone.id);
    await orm.batch([
      orm.delete(meals).where(eq(meals.recipeId, recipeId)),
      // SQLite can give a deleted recipe's id to the next one
      orm.delete(ratings).where(eq(ratings.recipeId, recipeId)),
      orm.delete(recipeTags).where(eq(recipeTags.recipeId, recipeId)),
      orm.delete(recipeExchanges).where(eq(recipeExchanges.recipeId, recipeId)),
      orm.delete(recipeAdditions).where(eq(recipeAdditions.recipeId, recipeId)),
    ]);
  });

/** Sets one week's food budget, or the usual one (`every`), or drops a week back to the usual one (`clear`). */
export const setWeekBudget = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const x = rec(d);
    const day = date(x.week);
    if (x.clear === true) return { day, range: null, every: false };
    const max = int(x.max, "budget", 1);
    return { day, range: { min: int(x.min, "budget", 0, max), max }, every: x.every === true };
  })
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const { range } = data;
    const week = await readWeekKey(me, data.day);
    if (range && !data.every) {
      await saveWithin(me, "weekBudgets", [orm.insert(weekBudgets).values({ userId: me, week, ...range })
        .onConflictDoUpdate({ target: [weekBudgets.userId, weekBudgets.week], set: range })]);
      return;
    }
    const drop = orm.delete(weekBudgets).where(and(eq(weekBudgets.userId, me), eq(weekBudgets.week, week)));
    if (!range) await drop;
    else await orm.batch([drop, orm.update(settings).set({ weeklyFood: range.max, weeklyFoodMin: range.min }).where(eq(settings.userId, me))]);
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown): Settings => {
    const x = rec(d);
    const eaters = checkEaters(x.eaters);
    const weeklyFood = int(x.weeklyFood, "weekly food budget", 0);
    const monthlyFood = int(x.monthlyFood, "monthly food budget", 0);
    return {
      currency: oneOf(x.currency, Object.keys(CURRENCIES) as Currency[], "currency"),
      people: eaters.length,
      eaters,
      weeklyFood,
      weeklyFoodMin: int(x.weeklyFoodMin, "weekly food budget", 0, weeklyFood),
      foodPeriod: oneOf<FoodPeriod>(x.foodPeriod, ["week", "month"], "kind of food budget"),
      monthlyFood,
      monthlyFoodMin: int(x.monthlyFoodMin, "monthly food budget", 0, monthlyFood),
      monthlyIncome: int(x.monthlyIncome, "monthly income", 0),
      monthlySaving: int(x.monthlySaving, "monthly saving", 0),
      goalName: text(x.goalName, "goal name", 60, true),
      goalTarget: int(x.goalTarget, "goal amount", 0),
      weekStart: int(x.weekStart, "start of the week", 0, 6),
    };
  })
  .handler(async ({ data, context }) => {
    // in a batch for the same reason as in saveFood
    await orm.batch([orm.insert(settings).values({ ...data, userId: context.user.id }).onConflictDoUpdate({ target: settings.userId, set: data })]);
  });

const optionalDate = (v: unknown) => (v == null ? null : date(v));
/** Adds a regular cost or income, or saves changes to one when it has an id. */
export const saveBill = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const x = rec(d);
    const kind = oneOf<BillKind>(x.kind, ["cost", "income"], "kind of payment");
    const repeats = oneOf(x.repeats, Object.keys(REPEATS) as Repeat[], "how often it repeats");
    const due = optionalDate(x.due);
    if (!due && repeats !== "month") throw new UserError(`Choose when it's ${kind === "income" ? "paid" : "due"}`);
    const starts = optionalDate(x.starts);
    const ends = optionalDate(x.ends);
    if (starts && ends && ends < starts) throw new UserError("The last day should be after the first day");
    return {
      id: x.id == null ? null : rowId(d).id,
      bill: { kind, name: text(x.name, "name", 60), amount: int(x.amount, "amount", 1), category: oneOf(x.category, CATEGORIES_OF[kind], "category"), repeats, due, starts, ends },
    };
  })
  .handler(async ({ data: { id, bill }, context }) => {
    const me = context.user.id;
    if (id === null) {
      await saveWithin(me, "bills", [orm.insert(bills).values({ ...bill, userId: me })]);
      return;
    }
    const old = await readBill(me, id);
    const update = orm.update(bills).set(bill).where(and(eq(bills.id, id), eq(bills.userId, me)));
    // single payments are kept by week or by month, so they mean nothing after a switch between the two
    if (byWeek(old.repeats) === byWeek(bill.repeats)) await update;
    else await orm.batch([update, orm.delete(billChanges).where(and(eq(billChanges.billId, id), eq(billChanges.userId, me), eq(billChanges.kind, "once")))]);
  });
const readBill = async (userId: number, id: number) => {
  const row = await orm.select({ repeats: bills.repeats }).from(bills).where(and(eq(bills.id, id), eq(bills.userId, userId))).get();
  if (!row) throw new UserError("That isn't there any more");
  return row;
};
/** Saves a change to a cost or income the user owns, or takes it away when the amount is null. Each write says whose it is too: the bill can go meanwhile, and its id to someone else's. */
const setChange = async (userId: number, kind: BillChange["kind"], { id, date, amount }: { id: number; date: string; amount: number | null }) => {
  await readBill(userId, id);
  if (amount === null) await orm.delete(billChanges).where(and(eq(billChanges.billId, id), eq(billChanges.userId, userId), eq(billChanges.kind, kind), eq(billChanges.date, date)));
  else {
    await saveWithin(userId, "billChanges", [orm.insert(billChanges).values({ billId: id, userId, kind, date, amount })
      .onConflictDoUpdate({ target: [billChanges.billId, billChanges.kind, billChanges.date], set: { amount }, setWhere: eq(billChanges.userId, userId) })]);
  }
};
const readChange = (d: unknown, min: number) => ({ ...rowId(d), date: date(rec(d).date), amount: rec(d).amount === null ? null : int(rec(d).amount, "amount", min) });
/** A new amount from a date on. */
export const setBillPrice = createServerFn({ method: "POST" })
  .middleware([changing]).validator((d: unknown) => readChange(d, 1))
  .handler(({ data, context }) => setChange(context.user.id, "from", data));
/** One payment's own amount; 0 skips it. `date` is the payment's `key` (lib/bills.ts). */
export const setBillPayment = createServerFn({ method: "POST" })
  .middleware([changing]).validator((d: unknown) => readChange(d, 0))
  .handler(({ data, context }) => setChange(context.user.id, "once", data));
export const deleteBill = createServerFn({ method: "POST" })
  .middleware([changing]).validator(rowId)
  .handler(async ({ data, context }) => {
    const [changes, [row]] = await orm.batch([
      orm.delete(billChanges).where(and(eq(billChanges.billId, data.id), eq(billChanges.userId, context.user.id))).returning(),
      orm.delete(bills).where(and(eq(bills.id, data.id), eq(bills.userId, context.user.id))).returning(),
    ]);
    return row ? keepForUndo(context.user.id, { kind: "bill", row, changes }) : null;
  });

export const addExpense = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const x = rec(d);
    return { date: date(x.date), category: oneOf(x.category, CATEGORIES, "category"), note: text(x.note, "note", 100, true), amount: int(x.amount, "amount", 1) };
  })
  .handler(async ({ data, context }) => {
    await saveWithin(context.user.id, "expenses", [orm.insert(expenses).values({ ...data, userId: context.user.id })]);
  });
export const deleteExpense = createServerFn({ method: "POST" })
  .middleware([changing]).validator(rowId)
  .handler(async ({ data, context }) => {
    const row = await orm.delete(expenses).where(and(eq(expenses.id, data.id), eq(expenses.userId, context.user.id))).returning().get();
    return row ? keepForUndo(context.user.id, { kind: "expense", row }) : null;
  });

/** Adds to the savings pot, or takes out of it with `out`. `week` says it's what was left of that week's food budget. */
export const addSaving = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const x = rec(d);
    return {
      amount: int(x.amount, "amount", 1), out: x.out === true, note: text(x.note ?? "", "reason", 100, true),
      date: x.date == null ? today() : date(x.date), day: x.week == null ? null : date(x.week),
    };
  })
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const week = data.day && (await readWeekKey(me, data.day));
    if (data.out && data.amount > (await readSaved(me))) throw new UserError("That's more than you have in savings");
    const row = { amount: data.out ? -data.amount : data.amount, week, note: data.note, date: data.date, userId: me };
    await saveWithin(me, "savings", [orm.insert(savings).values(row).onConflictDoNothing()]);
  });
export const deleteSaving = createServerFn({ method: "POST" })
  .middleware([changing]).validator(rowId)
  .handler(async ({ data, context }) => {
    const row = await orm.delete(savings).where(and(eq(savings.id, data.id), eq(savings.userId, context.user.id))).returning().get();
    return row ? keepForUndo(context.user.id, { kind: "saving", row }) : null;
  });

/** Plans the week to fit the food budget. `replace` starts again; otherwise only empty slots are filled, or just one kind of meal's with `slot`. */
export const planWeek = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ day: date(rec(d).week), replace: rec(d).replace === true, slot: rec(d).slot == null ? undefined : oneOf<Slot>(rec(d).slot, SLOTS, "meal") }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    await fillWeek(me, await readWeek(me, data.day), { replace: data.replace && !data.slot, only: data.slot });
  });

/** Takes every meal of one kind off a week, like all its snacks. */
export const clearSlot = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ day: date(rec(d).week), slot: oneOf<Slot>(rec(d).slot, SLOTS, "meal") }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const week = weekOf(data.day, await readWeekStart(me));
    const rows = await orm.delete(meals)
      .where(and(eq(meals.userId, me), eq(meals.slot, data.slot), gte(meals.date, week), lte(meals.date, addDays(week, 6)))).returning();
    return rows.length ? keepForUndo(me, { kind: "meals", rows }) : null;
  });

/** One week as the sums in lib/advice.ts take it, with the settings it came from. */
const readWeek = async (me: number, day: string) => {
  const [set, needs, own, exchanges] = await Promise.all([readSettings(me), readNeeds(me), readRecipes(me), readExchanges(me)]);
  if (!set || !needs) throw new UserError("Finish your setup first");
  const week = weekOf(day, set.weekStart);
  const [current, markRows, stockMap, priceMap, { items, base }, ratingMap] = await Promise.all([
    readMeals(me, week), readMarks(me, week), readStock(me, week), readPrices(me), readFood(own), readRatings(me),
  ]);
  const { people, size, kcal } = householdOf(set);
  return {
    set, week, today: today(), meals: current, menu: menuFor(needs, own, items, exchanges, ratingMap), people, size, kcal, stock: stockMap,
    pricing: { currency: set.currency, prices: priceMap, base, items },
    have: new Set(markRows.filter((m) => m.state === "have").map((m) => m.item)),
  };
};
/** What the food for days in this month costs, by week (`MonthFood` in lib/budget.ts). */
export const getMonthFood = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator((d: unknown) => {
    const { month } = rec(d);
    if (!isMonth(month)) throw new UserError("Check the month");
    return { month };
  })
  .handler(async ({ data, context }): Promise<{ userId: number; food: MonthFood }> => {
    const me = context.user.id;
    const set = await readSettings(me);
    const weeks = weeksIn(data.month, set?.weekStart ?? MONDAY);
    const [planned, logged] = await Promise.all([
      Promise.all(weeks.map(async (week) => shopByMonth(await readWeek(me, week))[data.month] ?? 0)),
      // whole weeks, because a shop logged on a day in the next month can cover this one's days too
      orm.select({ date: expenses.date, amount: expenses.amount }).from(expenses)
        .where(and(eq(expenses.userId, me), eq(expenses.category, "Groceries"), gte(expenses.date, weeks[0]), lte(expenses.date, addDays(weeks[weeks.length - 1], 6)))),
    ]);
    const food = Object.fromEntries(weeks.map((week, i) => {
      const shops = logged.filter((e) => e.date >= week && e.date <= addDays(week, 6));
      const shopped = shops.length > 0;
      const add = (rows: typeof shops) => rows.reduce((n, e) => n + e.amount, 0);
      // with a monthly budget, logShop has already split a shop between its months
      const spent = set?.foodPeriod === "month" ? add(shops.filter((e) => monthOf(e.date) === data.month)) : shopInMonth(add(shops), week, data.month);
      return [week, { planned: planned[i], shopped, cost: shopped ? spent : planned[i] }];
    }));
    return { userId: me, food };
  });

/** Logs what a week's shop cost. With a monthly budget, a week in two months counts towards each for the meals planned in it. */
export const logShop = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ day: date(rec(d).week), amount: int(rec(d).amount, "amount", 1) }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const w = await readWeek(me, data.day);
    const months = weekMonths(w.week);
    // a shop for another week still belongs to that week's budget
    const on = (days: string[]) => (days.includes(w.today) ? w.today : days[0]);
    const row = (day: string, amount: number, note: string) => orm.insert(expenses).values({ userId: me, date: day, category: "Groceries", note, amount });
    if (w.set.foodPeriod === "week" || months.length === 1) {
      await saveWithin(me, "expenses", [row(on(months.flatMap((m) => m.days)), data.amount, "Weekly shop")]);
      return;
    }
    const planned = shopByMonth(w);
    const total = months.reduce((n, m) => n + planned[m.month], 0);
    // with nothing planned, go by the days
    const first = Math.round(data.amount * (total ? planned[months[0].month] / total : months[0].days.length / 7));
    const parts = months.map((m, i) => ({ ...m, amount: i === 0 ? first : data.amount - first })).filter((p) => p.amount > 0)
      .map((p) => row(on(p.days), p.amount, `Weekly shop, food for ${shortDate(p.days[0])}${p.days.length > 1 ? ` to ${shortDate(p.days[p.days.length - 1])}` : ""}`));
    await saveWithin(me, "expenses", parts);
  });
const writeMeal = (me: number, { date, slot, recipeId, leftover = false }: Meal) =>
  orm.insert(meals).values({ date, slot, recipeId, leftover, userId: me })
    // another meal in its place hasn't been cooked
    .onConflictDoUpdate({ target: [meals.userId, meals.date, meals.slot], set: { recipeId, leftover, cooked: sql`case when ${meals.recipeId} = ${recipeId} and ${meals.leftover} = ${Number(leftover)} then ${meals.cooked} end` } });
type StockRow = { item: string; qty: number; fromKitchen: boolean };
const readStockRows = (userId: number, wk: string): Promise<StockRow[]> =>
  orm.select({ item: stock.item, qty: stock.qty, fromKitchen: stock.fromKitchen }).from(stock).where(and(eq(stock.userId, userId), eq(stock.week, weekKey(wk))));
/** `atHome` is the food this week has without buying it, saved with the plan in place of what it had. `lots` is the same with use-by dates, and only what's used in time is saved. Meals they've cooked stay, and days before `from` are left alone. */
async function fillWeek(me: number, read: Awaited<ReturnType<typeof readWeek>>, { replace = false, only, atHome, lots = [], from = "" }: { replace?: boolean; only?: Slot; atHome?: StockRow[]; lots?: Lot[]; from?: string }) {
  const { set, meals: current, ...w } = read;
  if (atHome) w.stock = Object.fromEntries(atHome.map((l) => [l.item, l.qty]));
  const week = weekKey(w.week);
  const budgets = await readBudgets(me, set.weekStart);
  const portions = w.people * w.size;
  const stays = (m: Meal) => !replace || m.date < from || !!m.cooked;
  const keep = current.filter(stays);
  const picked = pickMeals({ ...w, only, from, lots, portions, keep, budget: budgetFor({ settings: set, budgets }, w.week) });
  // a new plan has nothing to put over a thumbs down meal when it's all there is for that slot, so it comes off
  const filled = new Set(picked.map((m) => `${m.date} ${m.slot}`));
  const drop = current.filter((m) => !stays(m) && w.menu.get(m.recipeId)?.rating === "no" && !filled.has(`${m.date} ${m.slot}`));
  if (atHome && lots.length) {
    const fromKitchen = new Set(atHome.filter((r) => r.fromKitchen).map((r) => r.item));
    atHome = Object.entries(withLots(w.stock, lots, usable(lots, [...keep, ...picked], w.menu, portions, from)))
      .map(([item, qty]) => ({ item, qty, fromKitchen: fromKitchen.has(item) || lots.some((l) => l.item === item) }));
  }
  await saveWithin(me, atHome ? ["stock", "meals"] : "meals", [
    ...(atHome ? [orm.delete(stock).where(and(eq(stock.userId, me), eq(stock.week, week))), ...atHome.map((l) => orm.insert(stock).values({ ...l, userId: me, week }))] : []),
    ...picked.map((m) => writeMeal(me, m)),
    ...drop.map((m) => orm.delete(meals).where(and(eq(meals.userId, me), eq(meals.date, m.date), eq(meals.slot, m.slot)))),
  ]);
}

/** Counts what this week leaves in the packs as food for next week, then fills the gaps in next week's plan with meals that use it. */
export const planFromLeftovers = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ day: date(rec(d).week) }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const w = await readWeek(me, data.day);
    const keep = leftovers(w).filter((l) => l.keep !== "soon");
    const next = addDays(w.week, 7);
    // what they said they have beats what we worked out
    const counted = (await readStockRows(me, next)).filter((r) => r.fromKitchen);
    const left = keep.filter((l) => !counted.some((r) => r.item === l.ing.id)).map((l) => ({ item: l.ing.id, qty: l.qty, fromKitchen: false }));
    await fillWeek(me, await readWeek(me, next), { atHome: [...counted, ...left] });
  });

/** Takes the food in their kitchen off this week's shop or next week's, then fills its empty meals from today on with ones that use it. `replace` picks those days' meals again. */
export const planFromKitchen = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ day: date(rec(d).week), replace: rec(d).replace === true }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const w = await readWeek(me, data.day);
    const thisWeek = weekOf(w.today, w.set.weekStart);
    if (w.week !== thisWeek && w.week !== addDays(thisWeek, 7)) throw new UserError("You can plan this week or next week from your kitchen");
    const [list, before, had, markRows] = await Promise.all([readKitchen(me), w.week === thisWeek ? [] : readMeals(me, thisWeek), readStockRows(me, w.week), readMarks(me, w.week)]);
    const { keeps, lots } = kitchenStock({
      kitchen: list, items: w.pricing.items, menu: w.menu, portions: w.people * w.size, week: w.week, today: w.today, meals: [...before, ...w.meals],
      bought: new Set(markRows.filter((m) => m.state === "bought").map((m) => m.item)),
    });
    if (!Object.keys(keeps).length && !lots.length) throw new UserError("There's no food in your kitchen for this week's meals yet");
    const left = had.filter((r) => !r.fromKitchen && keeps[r.item] === undefined && !lots.some((l) => l.item === r.item));
    await fillWeek(me, w, { replace: data.replace, from: w.today, lots, atHome: [...left, ...Object.entries(keeps).map(([item, qty]) => ({ item, qty, fromKitchen: true }))] });
  });

/** Takes a meal's food out of their kitchen once they've cooked it, with what it makes for later days, or puts it back when `cooked` is false. */
export const cookMeal = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ date: date(rec(d).date), slot: oneOf<Slot>(rec(d).slot, SLOTS, "meal"), cooked: rec(d).cooked === true }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const w = await readWeek(me, data.date);
    const recipe = w.menu.get(w.meals.find((m) => mealKey(m) === mealKey(data))?.recipeId ?? "");
    if (!recipe) throw new UserError("That meal isn't on your plan any more");
    if (data.date > w.today) throw new UserError("You can say you've cooked it on the day");
    const batch = batches(w.meals, w.menu).get(mealKey(data));
    if (batch?.from) throw new UserError("That's left over from a meal you've cooked already");
    const dates = [data.date, ...(batch?.feeds ?? [])];
    const at = (day: string) => and(eq(meals.userId, me), eq(meals.date, day), eq(meals.slot, data.slot));
    // each write checks it's still as we found it, so pressing twice does it once
    const still = exists(orm.select({ date: meals.date }).from(meals).where(and(at(data.date), eq(meals.recipeId, recipe.id), data.cooked ? isNull(meals.cooked) : isNotNull(meals.cooked))));
    const took = data.cooked ? takeFor(await readKitchen(me), recipe, w.people * w.size * dates.length, w.pricing.items)
      : (await orm.select({ cooked: meals.cooked }).from(meals).where(at(data.date)).get())?.cooked ?? [];
    const [first, ...rest] = [
      ...took.map((t) => orm.update(kitchen).set({ qty: data.cooked ? sql`round(max(0, ${kitchen.qty} - ${t.qty}), 2)` : sql`round(${kitchen.qty} + ${t.qty}, 2)` })
        .where(and(eq(kitchen.id, t.id), eq(kitchen.userId, me), eq(kitchen.item, t.item), still))),
      // the meal itself last, because the others look at it
      ...dates.reverse().map((day) => orm.update(meals).set({ cooked: data.cooked ? (day === data.date ? took : []) : null }).where(and(at(day), eq(meals.recipeId, recipe.id), still))),
    ];
    await orm.batch([first, ...rest]);
  });

type Away = Pick<KeptInput, "name" | "item" | "place" | "qty">;
/** Puts what they bought in their kitchen: ingredients ticked off a week's list, and extras, each with how much there is. Each only goes in once. */
export const putAway = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const x = rec(d);
    // what they'd rather not have in their kitchen: it's only marked as dealt with
    const left = rec(x.left ?? { items: [], extras: [] });
    if (![x.items, x.extras, left.items, left.extras].every((l) => Array.isArray(l) && l.length <= 500)) throw new UserError("Check the shopping");
    const list = (l: unknown) => l as unknown[];
    return {
      day: date(x.week), items: list(x.items).map(item),
      extras: list(x.extras).map((e) => ({ ...rowId(e), item: rec(e).item == null ? null : item(rec(e).item), place: checkPlace(rec(e).place), qty: checkQty(rec(e).qty) })),
      left: { items: list(left.items).map(item), extras: list(left.extras).map((e) => rowId(e).id) },
    };
  })
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const [w, list] = await Promise.all([readWeek(me, data.day), readKitchen(me)]);
    const { items } = w.pricing;
    const shop = shoppingList(w.menu, w.meals.map((m) => m.recipeId), w.people * w.size, w.pricing, w.stock).filter((i) => i.packs > 0);
    const week = weekKey(w.week);
    const ids = JSON.stringify([...data.items, ...data.left.items].filter((id) => shop.some((i) => i.ing.id === id)));
    const extraIds = JSON.stringify([...data.extras.map((e) => e.id), ...data.left.extras]);
    const theseMarks = and(eq(marks.userId, me), eq(marks.week, week), eq(marks.state, "bought"), sql`${marks.item} in (select value from json_each(${ids}))`);
    const theseExtras = and(eq(todos.userId, me), eq(todos.done, true), sql`${todos.id} in (select value from json_each(${extraIds}))`);
    // claimed first, so sending it twice can't put it away twice
    const [gotItems, gotExtras] = await orm.batch([
      orm.update(marks).set({ away: true }).where(and(theseMarks, eq(marks.away, false))).returning({ item: marks.item }),
      orm.update(todos).set({ away: true }).where(and(theseExtras, eq(todos.away, false))).returning({ id: todos.id, title: todos.title }),
    ]);
    try {
      const away: Away[] = [
        ...gotItems.filter(({ item }) => data.items.includes(item)).flatMap(({ item }) => {
          const i = shop.find((s) => s.ing.id === item)!;
          // an exact product goes in as the food it is
          const id = baseId(item, items);
          const food = foodOf({ item: id }, items);
          return food ? [{ name: food.name, item: id, place: placeFor(food), qty: i.packs * i.ing.pack }] : [];
        }),
        ...gotExtras.flatMap(({ id, title }) => {
          const e = data.extras.find((x) => x.id === id);
          if (!e) return [];
          const food = isChoice(e.item ?? "", items) ? foodOf(e, items) : null;
          return { name: food?.name ?? title.slice(0, 60), item: food ? e.item : null, place: e.place, qty: e.qty };
        }),
      ].filter((a) => a.qty > 0);
      const on = today();
      // the same food can be on the list twice, as two products or as an extra too
      const merged = away.filter((a, n) => {
        const first = away.findIndex((b) => (a.item !== null ? b.item === a.item : b.item === null && sameName(a.name, b.name)));
        if (first !== n) away[first].qty += a.qty;
        return first === n;
      }).map((a) => ({ ...a, qty: round(a.qty) }));
      await saveWithin(me, ["kitchen", "kitchenLog"], [
        dropOldLog(me),
        ...merged.flatMap((a) => {
          const { into, moved } = rowFor(list, a);
          return [
            into ? orm.update(kitchen).set({ qty: sql`round(${kitchen.qty} + ${a.qty}, 2)`, since: on, useBy: null }).where(and(eq(kitchen.id, into.id), eq(kitchen.userId, me)))
              : orm.insert(kitchen).values({ ...a, userId: me, since: on, counted: on, ...(moved && { place: moved.place, low: moved.low, lasts: moved.lasts, price: moved.price, hints: moved.hints }) }),
            ...(moved ? [orm.update(kitchen).set({ low: null, lasts: null }).where(and(eq(kitchen.id, moved.id), eq(kitchen.userId, me)))] : []),
            topUpRow(me, a, a.qty),
          ];
        }),
      ]);
    } catch (e) {
      await orm.batch([
        orm.update(marks).set({ away: false }).where(and(theseMarks, sql`${marks.item} in (select value from json_each(${JSON.stringify(gotItems.map((x) => x.item))}))`)),
        orm.update(todos).set({ away: false }).where(and(theseExtras, sql`${todos.id} in (select value from json_each(${JSON.stringify(gotExtras.map((x) => x.id))}))`)),
      ]);
      throw e;
    }
  });

/** Takes something they threw away out of their kitchen, and keeps a record of it with what it was worth. */
export const throwAway = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ ...rowId(d), qty: checkQty(rec(d).qty) }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    const [w, list] = await Promise.all([readWeek(me, today()), readKitchen(me)]);
    const k = list.find((x) => x.id === data.id);
    if (!k) throw new UserError("That isn't there any more");
    const qty = round(Math.min(data.qty, k.qty));
    if (qty <= 0) throw new UserError("Check how much you threw away");
    const food = foodOf(k, w.pricing.items);
    const worth = food && k.item && !unpriced([k.item], w.pricing).length ? Math.round((qty / food.pack) * packPrice(k.item, w.pricing)) : null;
    await saveWithin(me, "kitchenLog", [
      dropOldLog(me),
      orm.update(kitchen).set({ qty: sql`round(max(0, ${kitchen.qty} - ${qty}), 2)` }).where(and(eq(kitchen.id, k.id), eq(kitchen.userId, me))),
      orm.insert(kitchenLog).values({ userId: me, date: today(), kind: "wasted", name: k.name, item: k.item, qty, worth }),
    ]);
    const log = await orm.select({ id: kitchenLog.id }).from(kitchenLog).where(and(eq(kitchenLog.userId, me), eq(kitchenLog.kind, "wasted"))).orderBy(desc(kitchenLog.id)).get();
    return log ? keepForUndo(me, { kind: "waste", id: k.id, log: log.id, qty }) : null;
  });

/** Takes one leftover off a week, when it's gone or was never there, so the shop buys it again. */
export const dropStock = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ day: date(rec(d).week), item: item(rec(d).item) }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    await orm.delete(stock).where(and(eq(stock.userId, me), eq(stock.week, await readWeekKey(me, data.day)), eq(stock.item, data.item)));
  });

export const setDayGuide = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ show: rec(d).show === true }))
  .handler(async ({ data, context }) => {
    await orm.update(settings).set({ dayGuide: data.show }).where(eq(settings.userId, context.user.id));
  });

/** Sets one meal, or clears it when `recipeId` is null. */
export const setMeal = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => {
    const x = rec(d);
    const slot = oneOf<Slot>(x.slot, SLOTS, "meal");
    if (x.recipeId !== null && typeof x.recipeId !== "string") throw new UserError("Unknown recipe");
    return { date: date(x.date), slot, recipeId: x.recipeId as string | null };
  })
  .handler(async ({ data, context }) => {
    const { recipeId, ...at } = data;
    const me = context.user.id;
    if (recipeId === null) {
      await orm.delete(meals).where(and(eq(meals.userId, me), eq(meals.date, at.date), eq(meals.slot, at.slot)));
    } else {
      await checkMeals(me, [data as Meal]);
      await saveWithin(me, "meals", [writeMeal(me, { ...at, recipeId })]);
    }
  });
const checkMeals = async (me: number, list: Meal[]) => {
  const [needs, own, exchanges] = await Promise.all([readNeeds(me), readRecipes(me), readExchanges(me)]);
  const { items } = await readFood(own);
  const menu = needs && menuFor(needs, own, items, exchanges);
  if (!menu || list.some((m) => menu.get(m.recipeId)?.slot !== m.slot)) throw new UserError("That recipe doesn't fit your food needs");
};

/** Sets several meals at once, all or none: swaps, or a meal cooked double (`leftover` on the later one). */
export const setMeals = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown): Meal[] => {
    const list = rec(d).meals;
    if (!Array.isArray(list) || !list.length || list.length > 28) throw new UserError("Check the meals");
    return list.map((m) => {
      const x = rec(m);
      if (typeof x.recipeId !== "string") throw new UserError("Unknown recipe");
      return { date: date(x.date), slot: oneOf<Slot>(x.slot, SLOTS, "meal"), recipeId: x.recipeId, leftover: x.leftover === true };
    });
  })
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    await checkMeals(me, data);
    await saveWithin(me, "meals", data.map((m) => writeMeal(me, m)));
  });

const item = (v: unknown) => {
  if (typeof v !== "string" || !isIngredient(v)) throw new UserError("Unknown item");
  return v;
};
export const markItem = createServerFn({ method: "POST" })
  .middleware([authedAs, changing])
  .validator((d: unknown) => {
    const x = rec(d);
    return { day: date(x.week), item: item(x.item), state: x.state === null ? null : oneOf(x.state, ["bought", "have"] as const, "item") };
  })
  .handler(async ({ data, context }) => {
    const { state, day, item } = data;
    const me = context.user.id;
    const at = { week: await readWeekKey(me, day), item };
    if (state === null) {
      await orm.delete(marks).where(and(eq(marks.userId, me), eq(marks.week, at.week), eq(marks.item, at.item)));
    } else {
      // not an error: a phone can send a tick from before the recipe changed, and would keep trying. It isn't on the list any more
      if (!(await canUse(me, item))) return;
      await saveWithin(me, "marks", [orm.insert(marks).values({ ...at, state, userId: me })
        .onConflictDoUpdate({ target: [marks.userId, marks.week, marks.item], set: { state } })]);
    }
  });

/** Saves the user's own price for a pack; null goes back to the shared one. */
export const setPrice = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator((d: unknown) => ({ item: item(rec(d).item), price: rec(d).price === null ? null : int(rec(d).price, "price", 0, 100_000) }))
  .handler(async ({ data, context }) => {
    const me = context.user.id;
    if (data.price === null) await orm.delete(prices).where(and(eq(prices.userId, me), eq(prices.item, data.item)));
    else {
      if (!(await canUse(me, data.item))) throw new UserError("That ingredient isn't in any of your recipes any more");
      await dropOldPrices(me);
      await saveWithin(me, "prices", [orm.insert(prices).values({ item: data.item, price: data.price, userId: me })
        .onConflictDoUpdate({ target: [prices.userId, prices.item], set: { price: data.price } })]);
    }
  });
