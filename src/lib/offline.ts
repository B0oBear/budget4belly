// The shopping list kept on the device, for shops with no signal: a small copy of it, and the changes that haven't reached the server yet.
// Only sums here. offlineStore.ts keeps them in localStorage and sends them.
import { amount, isCustom, type Currency, type ShopItem } from "./food";

export type Mark = "bought" | "have";
/** `at` is when it was added, which tells the server it already has one that's sent twice. */
export type Extra = { id: number; title: string; done: boolean; at: number; /** bought, and put in their kitchen */ away?: boolean };
type Listed = { week: string; marks: Record<string, string>; extras: Extra[] };

export type SavedItem = { id: string; name: string; aisle: string; qty: string; /** null when it has no price */ cost: number | null; /** what's at home already covers it */ stocked: boolean };
export type SavedList = Listed & { items: SavedItem[]; currency: Currency; checkLabels: boolean; savedAt: number };

/** Each says how things should end up, never "switch it", so sending one twice does no harm. */
export type Edit =
  | { kind: "mark"; week: string; item: string; state: Mark | null }
  | { kind: "done"; id: number; done: boolean }
  | { kind: "add"; title: string; done: boolean; at: number };
/** `userId` is whose it is: it's only ever sent as theirs. */
export type Change = Edit & { userId: number; /** new each time, so a change made while an older one is being sent isn't lost */ key: string; /** when they made it */ madeAt: number };

const target = (c: Edit) => (c.kind === "mark" ? `mark ${c.week} ${c.item}` : c.kind === "done" ? `done ${c.id}` : `add ${c.at}`);

/** Adds a change, which replaces an earlier one of theirs to the same thing. */
export function addChange(changes: Change[], userId: number, edit: Edit, key: string, madeAt = Date.now()): Change[] {
  const i = changes.findIndex((c) => c.userId === userId && target(c) === target(edit));
  const change = { ...edit, userId, key, madeAt };
  return i < 0 ? [...changes, change] : changes.map((c, n) => (n === i ? change : c));
}

/** An extra that hasn't been sent has no id of its own yet, so it gets a negative one. */
export const unsentId = (at: number) => -at;
/** Ticks an extra, sent or not. */
export function tickExtra(extra: Extra, done: boolean): Edit {
  return extra.id < 0 ? { kind: "add", title: extra.title, at: extra.at, done } : { kind: "done", id: extra.id, done };
}

/** The list as it'll be once the changes are sent. */
export function applyChanges<T extends Listed>(list: T, changes: Change[]): T {
  if (!changes.length) return list;
  const marks = { ...list.marks };
  let extras = list.extras;
  for (const c of changes) {
    if (c.kind === "mark") {
      if (c.week !== list.week) continue;
      if (c.state) marks[c.item] = c.state;
      else delete marks[c.item];
    } else if (c.kind === "done") extras = extras.map((e) => (e.id === c.id ? { ...e, done: c.done } : e));
    else if (extras.some((e) => e.at === c.at)) extras = extras.map((e) => (e.at === c.at ? { ...e, done: c.done } : e));
    else extras = [...extras, { id: unsentId(c.at), title: c.title, done: c.done, at: c.at }];
  }
  return { ...list, marks, extras };
}

export function savedItems(items: ShopItem[], noPrice: string[]): SavedItem[] {
  return items.map(({ ing, need, packs, cost }) => ({
    id: ing.id, name: ing.name, aisle: ing.aisle, qty: isCustom(ing.id) ? amount(need, ing.unit) : `${packs} × ${amount(ing.pack, ing.unit)}`,
    cost: noPrice.includes(ing.id) ? null : cost, stocked: packs === 0,
  }));
}

/** How many weeks' lists to keep. */
const KEEP = 3;
/** Puts a list first, over an older copy of the same week. Extras aren't tied to a week, so every list gets the latest. */
export const keepList = (lists: SavedList[], list: SavedList): SavedList[] =>
  [list, ...lists.filter((l) => l.week !== list.week).map((l) => ({ ...l, extras: list.extras }))].slice(0, KEEP);

const DAY = 86_400_000;
/** How long a list stays on the device after it was last saved: as long as a session does (`auth.server.ts`). */
export const LIST_DAYS = 30;
/** Changes that were never sent stay longer than a session, so there's time to sign in again and send them after it ends. */
export const CHANGE_DAYS = 60;
/** Leaves out what's been on the device too long. It only needs the device's clock. Gives back the same object when there's nothing to do. */
export function dropOld<T extends { lists: SavedList[]; changes: Change[] }>(saved: T, now: number): T {
  const lists = saved.lists.filter((l) => now - l.savedAt < LIST_DAYS * DAY);
  // ones from before they said when they were made count from now
  const changes = saved.changes.map((c) => (c.madeAt ? c : { ...c, madeAt: now })).filter((c) => now - c.madeAt < CHANGE_DAYS * DAY);
  const same = lists.length === saved.lists.length && changes.length === saved.changes.length && changes.every((c, i) => c === saved.changes[i]);
  return same ? saved : { ...saved, lists, changes };
}

/** Whether something failed because there's no internet, rather than because the server said no. */
export function isOffline(e: unknown) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (e instanceof DOMException) return e.name === "TimeoutError";
  // Chrome, Safari and Firefox each say it their own way. A missing module is an old page after an update, not this.
  return e instanceof TypeError && /^(failed to fetch|load failed|networkerror|the network|the internet)/i.test(e.message) && !/module/i.test(e.message);
}
