// Keeps the shopping list (lib/offline.ts) in this browser, and sends changes to it when there's internet.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { markItem } from "../server/planner";
import { addTodo, toggleTodo } from "../server/todos";
import { type Planner, plannedWeek } from "./load";
import { TOO_FAST } from "./limits";
import { menuFor, mustCheckLabels } from "./needs";
import { openFresh, switched } from "./fresh";
import { addChange, applyChanges, type Change, dropOld, type Edit, isOffline, keepList, type SavedList, savedItems } from "./offline";
import { shoppingList, unpriced } from "./food";

type Saved = { /** whose lists they are */ userId: number | null; lists: SavedList[]; /** anyone's who has used this device: each says whose it is */ changes: Change[] };
/** Why changes are still waiting: no internet, signed out, or what the server said. */
export type Problem = { kind: "offline" | "signin" } | { kind: "error"; message: string } | null;
type State = Saved & { problem: Problem };

const KEY = "shopping-offline-2";
/** Pages from before each change said whose it was still use this one, so never save who's signed in now to it. */
const OLD_KEY = "shopping-offline";
const EMPTY: State = { userId: null, lists: [], changes: [], problem: null };
const SEND_MS = 15_000;
const RETRY_MS = 20_000;

let state: State | null = null;
const listeners = new Set<() => void>();

function parse(key: string): { userId: number | null; lists: SavedList[]; changes: (Edit & { key: string })[] } | null {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<Saved> | null;
    if (s && Array.isArray(s.lists) && Array.isArray(s.changes)) return { userId: s.userId ?? null, lists: s.lists, changes: s.changes };
  } catch {
    // blocked or damaged: start again
  }
  return null;
}
/** What's in storage, without anything too old, which goes from there too. */
function read(): Saved {
  const saved = readAll();
  const kept = dropOld(saved, Date.now());
  if (kept !== saved) write(kept);
  return kept;
}
function write({ userId, lists, changes }: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ userId, lists, changes }));
  } catch {
    // storage blocked or full: it lasts until the page is closed
  }
}
function readAll(): Saved {
  const saved = (parse(KEY) as Saved | null) ?? EMPTY;
  const old = parse(OLD_KEY);
  if (!old || (!old.lists.length && !old.changes.length)) return saved;
  // theirs, by the old record's own `userId`: this one's may be someone who has signed in since. With nobody's, they can't be sent
  const { userId } = old;
  const had = new Set(saved.changes.map((c) => c.key));
  const changes = userId === null ? saved.changes : old.changes.filter((c) => !had.has(c.key)).reduce((all, c) => addChange(all, userId, c, c.key), saved.changes);
  const next = { ...(saved.userId === null ? { userId, lists: old.lists } : { userId: saved.userId, lists: saved.lists }), changes };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    // it stays theirs, for anything else that page saves
    localStorage.setItem(OLD_KEY, JSON.stringify({ userId, lists: [], changes: [] }));
  } catch {
    // full: they're still in the old one
  }
  return next;
}
const get = () => (state ??= { ...read(), problem: null });
function set(next: Partial<State>) {
  state = { ...get(), ...next };
  write(state);
  for (const l of listeners) l();
}
/** Gets what other tabs have saved, which this one may not have heard about yet. Do it before saving after a wait, or theirs is lost. */
function refresh() {
  state = { ...(stored() ? read() : dropOld(get(), Date.now())), problem: get().problem };
  for (const l of listeners) l();
}
/** Another tab changed it. */
const onStorage = (e: StorageEvent) => {
  if (e.key !== KEY && e.key !== OLD_KEY && e.key !== null) return;
  state = { ...read(), problem: get().problem };
  for (const l of listeners) l();
};
/** An installed app can stay open for weeks, so opening it again may not load the page. */
const onVisible = () => {
  if (document.visibilityState !== "visible") return;
  refresh();
};
function subscribe(l: () => void) {
  if (!listeners.size) {
    addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
  }
  listeners.add(l);
  return () => {
    listeners.delete(l);
    if (listeners.size) return;
    removeEventListener("storage", onStorage);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
const theirs = (changes: Change[], userId: number | null) => changes.filter((c) => c.userId === userId);
/** What's saved on this device, with only this person's changes, or those of whoever the lists belong to. Empty for the first paint, because the server can't know. */
export function useSaved(userId?: number) {
  const saved = useSyncExternalStore(subscribe, get, () => EMPTY);
  const whose = userId ?? saved.userId;
  const changes = useMemo(() => theirs(saved.changes, whose), [saved.changes, whose]);
  return { ...saved, changes };
}

/** Someone else's list never shows. Their unsent changes stay, for when they sign in again. */
export function own(userId: number) {
  if (get().userId !== userId) set({ ...EMPTY, userId, changes: get().changes });
}

export const change = (userId: number, edit: Edit) => set({ changes: addChange(get().changes, userId, edit, crypto.randomUUID()) });
/** Drops an extra that was never sent. */
export const forgetExtra = (userId: number, at: number) => set({ changes: get().changes.filter((c) => c.userId !== userId || c.kind !== "add" || c.at !== at) });

/** Keeps a copy of a week's list, on every page that has one, so it's right even if they never opened Shopping. It's saved as whoever's the data says it is. */
export function useSaveList(d: Planner) {
  const { userId } = d;
  useEffect(() => {
    // someone else signed in between the page asking who it's for and getting this, so it says the wrong name
    if (switched(userId)) void openFresh(location.pathname + location.search);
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
  }, [d]);
}

/** The server checks `userId` against who's signed in, which this page may not know yet, or be wrong about. */
function send(c: Change) {
  const signal = AbortSignal.timeout(SEND_MS);
  const { userId } = c;
  if (c.kind === "mark") return markItem({ data: { userId, week: c.week, item: c.item, state: c.state }, signal });
  if (c.kind === "done") return toggleTodo({ data: { userId, id: c.id, done: c.done }, signal });
  return addTodo({ data: { userId, title: c.title, done: c.done, at: c.at }, signal });
}

let sending = false;
/** Sends what this person has waiting. `reload` gets the page's data again before the changes are dropped, so nothing flickers back. */
export async function sync(userId: number | null, reload?: () => Promise<unknown>) {
  const waiting = () => theirs(get().changes, userId);
  if (sending || !waiting().length) return;
  sending = true;
  let problem: Problem = null;
  try {
    const work = async () => {
      // another tab may have sent some while this one waited
      refresh();
      const tried = new Set<string>();
      for (;;) {
        const sent: Change[] = [];
        for (let c; (c = waiting().find((x) => !tried.has(x.key))); ) {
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
              // the rest would only be refused too, so they wait for the next try
              if (message !== TOO_FAST) continue;
            }
            break;
          }
        }
        if (sent.length) {
          await reload?.().catch(() => {});
          const keys = new Set(sent.map((c) => c.key));
          refresh();
          const now = get();
          set({ lists: now.userId === userId ? now.lists.map((l) => applyChanges(l, sent)) : now.lists, changes: now.changes.filter((c) => !keys.has(c.key)) });
        }
        if (problem || !waiting().some((c) => !tried.has(c.key))) break;
      }
    };
    // one tab at a time, or an extra could be added twice
    await (navigator.locks ? navigator.locks.request(KEY, work) : work());
  } finally {
    sending = false;
    // not saved: another tab may have signed out and discarded these since
    state = { ...get(), problem };
    for (const l of listeners) l();
  }
  // made just as it finished
  if (!problem && waiting().length) void sync(userId, reload);
}
/** False when storage is blocked, and it's only in memory. */
function stored() {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** Sends this person's changes as they're made, when the internet comes back, and every so often while some are waiting. Null sends nothing. */
export function useSync(userId: number | null, reload?: () => Promise<unknown>) {
  const { changes } = useSaved(userId ?? undefined);
  // by key: syncing reads them from storage again, and a new copy of the same ones isn't a reason to try again
  const keys = changes.map((c) => c.key).join();
  useEffect(() => {
    void sync(userId, reload);
  }, [userId, keys]);
  useEffect(() => {
    const now = () => { if (document.visibilityState === "visible") void sync(userId, reload); };
    addEventListener("online", now);
    document.addEventListener("visibilitychange", now);
    const timer = changes.length ? setInterval(now, RETRY_MS) : undefined;
    return () => {
      removeEventListener("online", now);
      document.removeEventListener("visibilitychange", now);
      clearInterval(timer);
    };
  }, [userId, changes.length > 0]);
}

let asks = 0;
/**
 * Asks the server who's signed in, for `/offline`, which can't know. If it's nobody or someone else, the saved lists go. Only a clear answer counts: with no
 * signal, an error or anything else back, it returns null and the lists stay. Undefined means it has asked again since, so this answer is too old to use.
 */
export async function askWho(): Promise<{ userId: number | null } | null | undefined> {
  const ask = ++asks;
  const whenSaved = () => get().lists.map((l) => `${l.week} ${l.savedAt}`).join();
  const before = whenSaved();
  try {
    const res = await fetch("/api/session", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    const { userId } = (res.ok ? await res.json() : {}) as { userId?: unknown };
    if (ask !== asks) return undefined;
    if (userId !== null && typeof userId !== "number") return null;
    refresh();
    // another tab saved one while this waited, so they may have just signed in there
    if (userId !== get().userId && whenSaved() !== before) return askWho();
    if (userId !== null) own(userId);
    else if (get().lists.length) set({ lists: [] });
    return { userId };
  } catch {
    return ask === asks ? null : undefined;
  }
}

/** They've signed out here: their lists go, and their unsent changes too if they said so. Someone else may have signed in in another tab by now. */
export function leave(userId: number, discard: boolean) {
  refresh();
  const { userId: whose, lists, changes } = get();
  set({ lists: whose === userId ? [] : lists, changes: discard ? changes.filter((c) => c.userId !== userId) : changes });
}

/** They've deleted their account: nothing of theirs stays here, not even whose it was. */
export function forget(userId: number) {
  leave(userId, true);
  if (get().userId === userId) set({ userId: null });
  try {
    if (parse(OLD_KEY)?.userId === userId) localStorage.removeItem(OLD_KEY);
  } catch {
    // storage blocked: there's nothing in it
  }
}

/**
 * Unsent changes wait for the same person to sign in again, which they can't if they've deleted their account: on another device, or on this one if the answer never got here.
 * So it asks about anyone but who's signed in. Only the server saying an account is gone counts.
 */
export async function dropGone(userId: number | null) {
  const ids = [...new Set(get().changes.map((c) => c.userId))].filter((id) => id !== userId);
  if (!ids.length) return;
  try {
    const res = await fetch(`/api/session?ids=${ids.join()}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    const { gone } = (res.ok ? await res.json() : {}) as { gone?: unknown };
    if (Array.isArray(gone)) for (const id of ids) if (gone.includes(id)) forget(id);
  } catch {
    // no signal: it asks again next time
  }
}

/** Signed out: the list goes. Unsent changes stay for when the same person signs in again. */
export function useOwner(userId: number | null) {
  useEffect(() => {
    if (userId !== null) own(userId);
    else if (get().lists.length) set({ lists: [] });
    void dropGone(userId);
  }, [userId]);
}
