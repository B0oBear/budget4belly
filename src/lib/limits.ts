// How much one account can keep and how fast it can change things, so nobody can fill the database everyone shares. Years of ordinary use
// should fit. server/limits.server.ts holds people to these. What one recipe or meal can have is in LIMITS, TAG_LIMITS and MAX_ADDED.
import { LIMITS } from "./recipes";

/** The most rows of each kind, what to call them, and what to do about it. */
export const STORED = {
  // the owner can keep any number of these (planner.ts)
  recipes: { max: LIMITS.recipes, what: "recipes", fix: "Delete one to make room" },
  meals: { max: 20_000, what: "planned meals", fix: "Clear some from older weeks to make room" },
  marks: { max: 30_000, what: "ticks on your shopping lists", fix: "Untick some in older weeks to make room" },
  todos: { max: 2_000, what: "extra shopping items", fix: "Remove some to make room" },
  stock: { max: 10_000, what: "leftovers", fix: "Take some off older weeks to make room" },
  kitchen: { max: 1_000, what: "things in your kitchen", fix: "Remove some to make room" },
  kitchenLog: { max: 20_000, what: "records of what you topped up and threw away", fix: "The oldest go after two years" },
  prices: { max: 5_000, what: "prices of your own", fix: "Clear some to make room" },
  expenses: { max: 20_000, what: "expenses", fix: "Delete some old ones to make room" },
  savings: { max: 5_000, what: "changes to your savings", fix: "Delete some to make room" },
  bills: { max: 500, what: "regular costs and income", fix: "Delete some to make room" },
  billChanges: { max: 5_000, what: "changes to your regular costs and income", fix: "Take some away to make room" },
  weekBudgets: { max: 1_000, what: "weeks with their own budget", fix: "Put some back to your usual budget to make room" },
  ratings: { max: 5_000, what: "ratings", fix: "Take some away to make room" },
  recipeTags: { max: 10_000, what: "tags on your meals", fix: "Take some off to make room" },
  recipeExchanges: { max: 5_000, what: "swapped ingredients", fix: "Put some back to make room" },
  recipeAdditions: { max: 5_000, what: "added ingredients", fix: "Take some out to make room" },
};
export type Stored = keyof typeof STORED;
export const fullMessage = (kind: Stored) => `You can keep up to ${STORED[kind].max.toLocaleString("en-GB")} ${STORED[kind].what}. ${STORED[kind].fix}`;

/** Changes one account can make in `seconds`. A phone sending a few weeks' ticks after no signal makes hundreds at once, and that has to fit, from more than one. */
export const CHANGES = { max: 2_000, seconds: 300 };
export const TOO_FAST = "You're making changes faster than we can keep up with. Wait a few minutes and try again.";
