// The app's tables (Drizzle). To change them: edit this file, run `npm run db:generate` (drizzle-kit writes the next
// migration into drizzle/), commit drizzle/. Never edit or delete a migration that has been deployed.
import type { BillCategory, BillChange, BillKind, Repeat } from "../lib/bills";
import type { FoodPeriod } from "../lib/budget";
import type { Eater } from "../lib/eaters";
import type { ItemDiet, Level, Rating, Slot } from "../lib/food";
import type { EventKind, Place, Taken } from "../lib/kitchen";
import type { Line } from "../lib/recipes";
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: integer().primaryKey(),
  /** Stored lowercased (signUp/signIn lowercase what's typed). */
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text("password_hash").notNull(),
  /** SHA-256 of the code that resets a forgotten password. Null for accounts that haven't made one. */
  recoveryHash: text("recovery_hash"),
  /** When that code was made (ms). Set it wherever recoveryHash is. Null when there's no code, or it's from before we kept this. */
  recoveryAt: integer("recovery_at"),
  /** SHA-256 of a one-time code the owner made for someone locked out, and when it stops working (ms). Works as well as their own code. */
  helpHash: text("help_hash"),
  helpUntil: integer("help_until"),
  /** Which password sessions are for: a new one moves it (`moved` in auth.ts, always later than the last), and sessions from before stop counting. */
  sessionsFrom: integer("sessions_from").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

/** People the owner has invited who haven't signed up yet. Signing up deletes theirs. */
export const invites = sqliteTable("invites", {
  /** Lowercased. The account they make has this email. */
  email: text().primaryKey(),
  /** SHA-256 of the code in their link. */
  codeHash: text("code_hash").notNull().unique(),
  /** When the link stops working (ms). */
  until: integer().notNull(),
});

const owner = () => integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" });

// Money is whole pence/cents everywhere. Dates are YYYY-MM-DD text; a week is the date of a Monday, whatever day
// the user's weeks start on (weekKey in lib/plan.ts).
export const settings = sqliteTable("settings", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  currency: text().notNull(),
  people: integer().notNull(),
  /** Who they're feeding, one for each of `people` (lib/eaters.ts). Null until they've said. */
  eaters: text({ mode: "json" }).$type<Eater[]>(),
  /** The usual week's food budget: up to weeklyFood, and from weeklyFoodMin when it's a range (0 when it isn't).
   *  Money left blank on the form is 0, and a goal without a name is "". */
  weeklyFood: integer("weekly_food").notNull(),
  weeklyFoodMin: integer("weekly_food_min").notNull().default(0),
  /** Which budget counts: the weekly one above, or the monthly one below. The other is kept in case they switch back. */
  foodPeriod: text("food_period").$type<FoodPeriod>().notNull().default("week"),
  monthlyFood: integer("monthly_food").notNull().default(0),
  monthlyFoodMin: integer("monthly_food_min").notNull().default(0),
  monthlyIncome: integer("monthly_income").notNull(),
  monthlySaving: integer("monthly_saving").notNull(),
  goalName: text("goal_name").notNull(),
  goalTarget: integer("goal_target").notNull(),
  /** The day the user's weeks start on: 0 is Sunday, 6 is Saturday. */
  weekStart: integer("week_start").notNull().default(1),
  /** Shows the daily food guide on the Meals page. */
  dayGuide: integer("day_guide", { mode: "boolean" }).notNull().default(true),
});

/** The food form everyone fills in after signing up. Lists hold ids from lib/needs.ts. */
export const foodNeeds = sqliteTable("food_needs", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  diet: text().notNull(),
  allergies: text({ mode: "json" }).notNull(),
  intolerances: text({ mode: "json" }).notNull(),
  avoid: text({ mode: "json" }).notNull(),
});

/** Weeks whose food budget differs from the usual one in settings. */
export const weekBudgets = sqliteTable(
  "week_budgets",
  { userId: owner(), week: text().notNull(), min: integer().notNull(), max: integer().notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.week] })],
);

/** Regular costs and regular income. What each column means is on `Bill` in lib/bills.ts. */
export const bills = sqliteTable(
  "bills",
  {
    id: integer().primaryKey(),
    userId: owner(),
    name: text().notNull(),
    amount: integer().notNull(),
    kind: text().$type<BillKind>().notNull().default("cost"),
    category: text().$type<BillCategory>().notNull().default("Other"),
    repeats: text().$type<Repeat>().notNull().default("month"),
    due: text(),
    starts: text(),
    ends: text(),
  },
  (t) => [index("bills_user").on(t.userId)],
);

/** New amounts for a regular cost or income, and single payments with their own amount (`BillChange` in lib/bills.ts). */
export const billChanges = sqliteTable(
  "bill_changes",
  {
    billId: integer("bill_id").notNull().references(() => bills.id, { onDelete: "cascade" }),
    userId: owner(),
    kind: text().$type<BillChange["kind"]>().notNull(),
    date: text().notNull(),
    amount: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.billId, t.kind, t.date] }), index("bill_changes_user").on(t.userId)],
);

export const expenses = sqliteTable(
  "expenses",
  {
    id: integer().primaryKey(),
    userId: owner(),
    date: text().notNull(),
    category: text().notNull(),
    note: text().notNull(),
    amount: integer().notNull(),
  },
  (t) => [index("expenses_user").on(t.userId, t.date)],
);

/** Money added to the savings pot, or taken out of it (a minus amount), and why if they said. `week` is set when it's what was left of that week's food budget (once a week). */
export const savings = sqliteTable(
  "savings",
  { id: integer().primaryKey(), userId: owner(), date: text().notNull(), amount: integer().notNull(), week: text(), note: text().notNull().default("") },
  (t) => [uniqueIndex("savings_user_week").on(t.userId, t.week)],
);

export const meals = sqliteTable(
  "meals",
  { userId: owner(), date: text().notNull(), slot: text().notNull(), recipeId: text("recipe_id").notNull(),
    /** Cooked along with an earlier meal of the same recipe, if that's still on the plan (batches in lib/advice.ts). */
    leftover: integer({ mode: "boolean" }).notNull().default(false),
    /** What cooking it took out of their kitchen, to put back if they say they didn't. Null until they say they cooked it. */
    cooked: text({ mode: "json" }).$type<Taken[]>(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date, t.slot] })],
);

/** Recipes people added themselves. The owner's are everyone's (readRecipes in planner.ts). Plans refer to one as "own-<id>" (ownId in lib/recipes.ts). */
export const recipes = sqliteTable(
  "recipes",
  {
    id: integer().primaryKey(),
    userId: owner(),
    name: text().notNull(),
    slot: text().$type<Slot>().notNull(),
    servings: integer().notNull(),
    /** Grams in one portion. */
    portion: integer(),
    mins: integer(),
    /** What kind of dish it is (lib/categories.ts). Null until they choose. */
    category: text(),
    ingredients: text({ mode: "json" }).$type<Line[]>().notNull(),
    steps: text({ mode: "json" }).$type<string[]>().notNull(),
  },
  (t) => [index("recipes_user").on(t.userId)],
);

/** What the user thinks of a meal, ours or their own ("own-<id>"). No row means not rated. */
export const ratings = sqliteTable(
  "ratings",
  { userId: owner(), recipeId: text("recipe_id").notNull(), rating: text().$type<Rating>().notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.recipeId] })],
);

/** Labels people make up for meals, ours or anyone's they can see. Only they see them. */
export const recipeTags = sqliteTable(
  "recipe_tags",
  { userId: owner(), recipeId: text("recipe_id").notNull(), tag: text().notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.recipeId, t.tag] })],
);

/** Ingredients someone swapped in a recipe, for every time they have it (lib/exchanges.ts). `item` is the recipe's own, and `instead` is "" to leave it out. */
export const recipeExchanges = sqliteTable(
  "recipe_exchanges",
  { userId: owner(), recipeId: text("recipe_id").notNull(), item: text().notNull(), instead: text().notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.recipeId, t.item] })],
);

/** Foods someone added to a recipe, for every time they have it (lib/exchanges.ts). `qty` is for one portion, in the food's own unit. */
export const recipeAdditions = sqliteTable(
  "recipe_additions",
  { userId: owner(), recipeId: text("recipe_id").notNull(), item: text().notNull(), qty: real().notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.recipeId, t.item] })],
);

/** Shopping list marks: "bought" is in the trolley, "have" is already at home and costs nothing this week. */
export const marks = sqliteTable(
  "marks",
  { userId: owner(), week: text().notNull(), item: text().notNull(), state: text().notNull(),
    /** They bought it and have put it in their kitchen. */
    away: integer({ mode: "boolean" }).notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.userId, t.week, t.item] })],
);

/** Food a week's shop doesn't need to buy: left over from the week before, or from their kitchen when that week was planned around it. Amounts are in the ingredient's unit. */
export const stock = sqliteTable(
  "stock",
  { userId: owner(), week: text().notNull(), item: text().notNull(), qty: real().notNull(), fromKitchen: integer("from_kitchen", { mode: "boolean" }).notNull().default(false) },
  (t) => [primaryKey({ columns: [t.userId, t.week, t.item] })],
);

/** What people say they have at home, food or not. What each column means is on `Kept` in lib/kitchen.ts. */
export const kitchen = sqliteTable(
  "kitchen",
  {
    id: integer().primaryKey(),
    userId: owner(),
    name: text().notNull(),
    item: text(),
    place: text().$type<Place>().notNull(),
    qty: real().notNull(),
    low: real(),
    lasts: integer(),
    since: text().notNull(),
    counted: text().notNull().default(""),
    useBy: text("use_by"),
    price: integer(),
    hints: integer({ mode: "boolean" }).notNull().default(true),
  },
  (t) => [index("kitchen_user").on(t.userId)],
);

/** When people topped something up, and what they threw away (`KitchenEvent` in lib/kitchen.ts). Kept for LOG_YEARS. */
export const kitchenLog = sqliteTable(
  "kitchen_log",
  {
    id: integer().primaryKey(),
    userId: owner(),
    date: text().notNull(),
    kind: text().$type<EventKind>().notNull(),
    name: text().notNull(),
    item: text(),
    qty: real().notNull(),
    worth: integer(),
  },
  (t) => [index("kitchen_log_user").on(t.userId, t.date)],
);

/** The user's own pack prices, over basePrices, the cheapest product and the estimates in lib/food.ts. */
export const prices = sqliteTable(
  "prices",
  { userId: owner(), item: text().notNull(), price: integer().notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.item] })],
);

/** Pack prices the owner typed in, in pence. They win over the cheapest product, for everyone (basePrices.ts). */
export const basePrices = sqliteTable("base_prices", {
  item: text().primaryKey(),
  price: integer().notNull(),
  /** The day it was typed in. */
  pricedOn: text("priced_on").notNull(),
});

/**
 * Every product in the Supermarket Prices API, copied here when the owner loads prices (catalogue.server.ts). Rows are never deleted, because
 * people's recipes can point at one: `gone` marks those the shops no longer list. Prices are in pence.
 */
export const products = sqliteTable(
  "products",
  {
    id: integer().primaryKey(),
    /** The API's own id. */
    sku: text().notNull().unique(),
    store: text().notNull(),
    name: text().notNull(),
    url: text(),
    price: integer().notNull(),
    was: integer(),
    member: integer(),
    unitPrice: text("unit_price"),
    offer: text(),
    /** YYYY-MM-DD, when the price was seen. */
    seen: text().notNull(),
    /** The generic item it counts as (lib/matching.ts), and how much of it there is, in that item's unit. Null when we can't tell. */
    item: text(),
    pack: real(),
    /** The size was worked out from the unit price or a typical weight. */
    rough: integer({ mode: "boolean" }).notNull().default(false),
    /** The owner chose `item` and `pack`, so loading prices leaves them alone. */
    fixed: integer({ mode: "boolean" }).notNull().default(false),
    gone: integer({ mode: "boolean" }).notNull().default(false),
  },
  (t) => [index("products_item").on(t.item)],
);

/** Items the owner added for people to use in their own recipes (items.ts). Priced like the built-in ones. */
export const items = sqliteTable("items", {
  /** "item-<8 hex digits>" */
  id: text().primaryKey(),
  name: text().notNull(),
  pack: integer().notNull(),
  unit: text().$type<"g" | "ml" | "items">().notNull(),
  each: integer(),
  aisle: text().notNull(),
  diet: text().$type<ItemDiet>().notNull(),
  levels: text({ mode: "json" }).$type<Record<string, Level>>().notNull(),
  /** Per 100g or 100ml, or in one item. Both 0 when `hasNutrition` is false. */
  kcal: real().notNull(),
  protein: real().notNull(),
  hasNutrition: integer("has_nutrition", { mode: "boolean" }).notNull(),
  veg: text().$type<"v" | "">().notNull(),
});

/** Extra shopping list items that no recipe needs (washing-up liquid and so on). */
export const todos = sqliteTable(
  "todos",
  {
    id: integer().primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    title: text().notNull(),
    done: integer({ mode: "boolean" }).notNull().default(false),
    /** Bought, and put in their kitchen. */
    away: integer({ mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("todos_user").on(t.userId, t.createdAt)],
);
