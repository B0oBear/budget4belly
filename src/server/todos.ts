// Todo server functions: every one runs as the signed-in user (`authed` middleware) and only touches their rows.
import { createServerFn } from "@tanstack/react-start";
import { and, asc, desc, eq, not } from "drizzle-orm";
import { authed, authedAs } from "./auth";
import { orm } from "./db.server";
import { changing } from "./limits";
import { saveWithin } from "./limits.server";
import { todos } from "./schema";
import { keepForUndo } from "./undo.server";
import { UserError } from "../lib/userError";

export type Todo = { id: number; title: string; done: boolean; createdAt: number };

const id = (d: unknown) => {
  const n = Number((d as { id?: unknown })?.id);
  if (!Number.isSafeInteger(n)) throw new UserError("bad id");
  return { id: n };
};
const mine = (todoId: number, userId: number) => and(eq(todos.id, todoId), eq(todos.userId, userId));

export const listTodos = createServerFn({ method: "GET" })
  .middleware([authed])
  .handler(async ({ context }): Promise<Todo[]> =>
    orm.select({ id: todos.id, title: todos.title, done: todos.done, createdAt: todos.createdAt }).from(todos)
      .where(eq(todos.userId, context.user.id)).orderBy(asc(todos.done), desc(todos.createdAt))
  );

export const addTodo = createServerFn({ method: "POST" })
  .middleware([authedAs, changing])
  .validator((d: unknown) => {
    const title = String((d as { title?: unknown })?.title ?? "").trim();
    if (!title || title.length > 500) throw new UserError("title must be 1-500 characters");
    const { at, done } = d as { at?: unknown; done?: unknown };
    if (at !== undefined && (!Number.isSafeInteger(at) || Number(at) <= 0)) throw new UserError("bad time");
    return { title, done: done === true, at: at === undefined ? null : Number(at) };
  })
  .handler(async ({ data: { title, done, at }, context }) => {
    const userId = context.user.id;
    // `at` is when it was added on their device. With a bad signal it can be sent twice, and the second is only for whether it's ticked.
    if (at !== null && (await orm.update(todos).set({ done }).where(and(eq(todos.userId, userId), eq(todos.createdAt, at), eq(todos.title, title))).returning({ id: todos.id })).length) return;
    await saveWithin(userId, "todos", [orm.insert(todos).values({ userId, title, done, createdAt: at ?? Date.now() })]);
  });

/** Sets `done`, or switches it for pages opened before they said which. */
export const toggleTodo = createServerFn({ method: "POST" })
  .middleware([authedAs, changing])
  .validator((d: unknown) => {
    const { done } = (d ?? {}) as { done?: unknown };
    return { ...id(d), done: typeof done === "boolean" ? done : null };
  })
  .handler(async ({ data, context }) => {
    // taken off "bought", so if it's bought again it can go in the kitchen again
    await orm.update(todos).set({ done: data.done ?? not(todos.done), ...(data.done ? {} : { away: false }) }).where(mine(data.id, context.user.id));
  });

export const deleteTodo = createServerFn({ method: "POST" })
  .middleware([changing])
  .validator(id)
  .handler(async ({ data, context }) => {
    const row = await orm.delete(todos).where(mine(data.id, context.user.id)).returning().get();
    return row ? keepForUndo(context.user.id, { kind: "todo", row }) : null;
  });
