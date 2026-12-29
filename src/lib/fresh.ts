// Leaves nothing of the last person's in the page when someone else signs in. Going from page to page keeps data the router has loaded for half an hour and shows it
// again before it asks for new, and other things live in memory too. So when who's signed in changes, here or in another tab, the page is loaded afresh.

/** Whose pages these are. Undefined until the first one is up, null when nobody's signed in. */
let shown: number | null | undefined;
/** Only from an effect: on the server this would be shared by everyone. */
export const showing = (userId: number | null) => { if (shown === undefined) shown = userId; };
let stale = false;
let held = false;
/** While a recovery code nobody has saved is up, over every page: loading the page afresh would lose it, so that waits. */
export const hold = (on: boolean) => { held = on; };
/** Whether someone else, or nobody, is signed in now, so the page has to be loaded afresh. `page` is who the page is for, if it's known before it's up. */
export function switched(userId: number | null, page = shown) {
  // one request is one person's there, and this would be shared by everyone
  if (typeof window === "undefined") return false;
  // once true it stays so: what they loaded meanwhile is in memory, even if the first person is back
  if (page !== undefined && page !== userId) stale = true;
  return stale && !held;
}

/** Loads a page of ours from the server. It never resolves, so nothing after it runs on the old page. */
export function openFresh(path: string): Promise<never> {
  // some browsers keep the old page for the Back button
  addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
  location.assign(path);
  return new Promise(() => {});
}

const CHANNEL = "account-deleted";
const channel = () => (typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL));
let saidIt = false;
/** Tells other tabs that this account is gone. */
export function sayDeleted(userId: number) {
  saidIt = true;
  const c = channel();
  c?.postMessage(userId);
  c?.close();
}
/** Calls `then` when another tab deletes this account. Returns how to stop. */
export function onDeleted(userId: number, then: () => void) {
  const c = channel();
  // this tab hears itself too
  if (c) c.onmessage = (e) => { if (e.data === userId && !saidIt) then(); };
  return () => c?.close();
}
