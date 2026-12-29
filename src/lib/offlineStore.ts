// Keeps the shopping list (lib/offline.ts) in this browser, and sends changes to it when there's internet.
import { useEffect, useSyncExternalStore } from "react";
import { markItem } from "../server/planner";
import { addTodo, toggleTodo } from "../server/todos";
import { type Planner, plannedWeek } from "./load";
import { menuFor, mustCheckLabels } from "./needs";
import { addChange, applyChanges, type Change, isOffline, keepList, type SavedList, savedItems } from "./offline";
import { shoppingList, unpriced } from "./food";

type Saved = { /** whose it is */ userId: number | null; lists: SavedList[]; changes: Change[] };
/** Why changes are still waiting: no internet, signed out, or what the server said. */
export type Problem = { kind: "offline" | "signin" } | { kind: "error"; message: string } | null;
type State = Saved & { problem: Problem };

const KEY = "shopping-offline";
const EMPTY: State = { userId: null, lists: [], changes: [], problem: null };
const SEND_MS = 15_000;
const RETRY_MS = 20_000;

let state: State | null = null;
const listeners = new Set<() => void>();

function read(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    if (s && Array.isArray(s.lists) && Array.isArray(s.changes)) return { userId: s.userId ?? null, lists: s.lists, changes: s.changes };
  } catch {
    // blocked or damaged: start again
  }
  return EMPTY;
}
const get = () => (state ??= { ...read(), problem: null });
function set(next: Partial<State>) {
  state = { ...get(), ...next };
  try {
    const { userId, lists, changes } = state;
    localStorage.setItem(KEY, JSON.stringify({ userId, lists, changes }));
  } catch {
    // storage blocked or full: it lasts until the page is closed
  }
  for (const l of listeners) l();
}
/** Another tab changed it. */
const onStorage = (e: StorageEvent) => {
  if (e.key !== KEY && e.key !== null) return;
  state = { ...read(), problem: get().problem };
  for (const l of listeners) l();
};
function subscribe(l: () => void) {
  if (!listeners.size) addEventListener("storage", onStorage);
  listeners.add(l);
  return () => {
    listeners.delete(l);
    if (!listeners.size) removeEventListener("storage", onStorage);
  };
}
/** What's saved on this device. Empty for the first paint, because the server can't know. */
export const useSaved = () => useSyncExternalStore(subscribe, get, () => EMPTY);

/** Someone else's list never shows, nor do their changes get sent as this person's. */
function own(userId: number) {
  if (get().userId !== userId) set({ ...EMPTY, userId });
}

export const change = (edit: Parameters<typeof addChange>[1]) => set({ changes: addChange(get().changes, edit, crypto.randomUUID()) });
/** Drops an extra that was never sent. */
export const forgetExtra = (at: number) => set({ changes: get().changes.filter((c) => c.kind !== "add" || c.at !== at) });

/** Keeps a copy of a week's list, on every page that has one, so it's right even if they never opened Shopping. */
export function useSaveList(userId: number, d: Planner) {
  useEffect(() => {
    own(userId);
    const w = plannedWeek(d, menuFor(d.needs, d.own, d.items, d.exchanges));
    const items = shoppingList(w.menu, w.meals.map((m) => m.recipeId), w.people * w.size, w.pricing, w.stock);
    const noPrice = unpriced(items.map((i) => i.ing.id), w.pricing);
    set({
      lists: keepList(get().lists, {
        week: d.week, marks: d.marks, extras: d.extras, items: savedItems(items, noPrice),
        currency: d.settings.currency, checkLabels: mustCheckLabels(d.needs), savedAt: Date.now(),
      }),
    });
  }, [userId, d]);
}

function send(c: Change) {
  const signal = AbortSignal.timeout(SEND_MS);
  if (c.kind === "mark") return markItem({ data: { week: c.week, item: c.item, state: c.state }, signal });
  if (c.kind === "done") return toggleTodo({ data: { id: c.id, done: c.done }, signal });
  return addTodo({ data: { title: c.title, done: c.done, at: c.at }, signal });
}

let sending = false;
/** Sends what's waiting. `reload` gets the page's data again before the changes are dropped, so nothing flickers back. */
async function sync(reload?: () => Promise<unknown>) {
  if (sending || !get().changes.length) return;
  sending = true;
  let problem: Problem = null;
  try {
    const work = async () => {
      // another tab may have sent some while this one waited
      if (stored()) state = { ...read(), problem: get().problem };
      const tried = new Set<string>();
      for (;;) {
        const sent: Change[] = [];
        for (let c; (c = get().changes.find((x) => !tried.has(x.key))); ) {
          tried.add(c.key);
          try {
            await send(c);
            sent.push(c);
          } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            if (isOffline(e)) problem = { kind: "offline" };
            else if (message === "Sign in first") problem = { kind: "signin" };
            else {
              problem = { kind: "error", message };
              continue;
            }
            break;
          }
        }
        if (sent.length) {
          await reload?.().catch(() => {});
          const keys = new Set(sent.map((c) => c.key));
          const now = get();
          set({ lists: now.lists.map((l) => applyChanges(l, sent)), changes: now.changes.filter((c) => !keys.has(c.key)) });
        }
        if (problem || !get().changes.some((c) => !tried.has(c.key))) break;
      }
    };
    // one tab at a time, or an extra could be added twice
    await (navigator.locks ? navigator.locks.request(KEY, work) : work());
  } finally {
    sending = false;
    set({ problem });
  }
  // made just as it finished
  if (!problem && get().changes.length) void sync(reload);
}
/** False when storage is blocked, and it's only in memory. */
function stored() {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** Sends changes as they're made, when the internet comes back, and every so often while some are waiting. */
export function useSync(reload?: () => Promise<unknown>) {
  const { changes, problem } = useSaved();
  useEffect(() => {
    void sync(reload);
  }, [changes]);
  useEffect(() => {
    const now = () => { if (document.visibilityState === "visible") void sync(reload); };
    addEventListener("online", now);
    document.addEventListener("visibilitychange", now);
    const timer = changes.length && problem ? setInterval(now, RETRY_MS) : undefined;
    return () => {
      removeEventListener("online", now);
      document.removeEventListener("visibilitychange", now);
      clearInterval(timer);
    };
  }, [changes.length > 0, problem]);
}

/** Signed out: the list goes. Unsent changes stay for when the same person signs in again. */
export function useOwner(userId: number | null) {
  useEffect(() => {
    if (userId !== null) own(userId);
    else if (get().lists.length) set({ lists: [] });
  }, [userId]);
}
