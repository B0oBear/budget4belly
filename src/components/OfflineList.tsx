import { useEffect, useState, type FormEvent } from "react";
import { AISLES, money } from "../lib/food";
import { applyChanges, type Edit, type SavedItem, tickExtra } from "../lib/offline";
import { askWho, change, forgetExtra, useSaved, useSync } from "../lib/offlineStore";
import { addDays, shortDate } from "../lib/plan";
import { useAppShell } from "./InstallApp";
import { LabelWarning } from "./LabelNote";
import { Meter } from "./ui";

const CHECK_MS = 20_000;

/** Whether the server answers, and if anyone's signed in. Being on wifi doesn't mean it does, so this asks it. */
function useServer() {
  const [server, setServer] = useState<"offline" | "signedOut" | "signedIn">("offline");
  useEffect(() => {
    let on = true;
    let asked = 0;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const n = ++asked;
      const who = await askWho();
      // a slow answer to an older check doesn't count
      if (on && n === asked) setServer(!who ? "offline" : who.userId === null ? "signedOut" : "signedIn");
    };
    const lost = () => setServer("offline");
    void check();
    const timer = setInterval(check, CHECK_MS);
    addEventListener("online", check);
    addEventListener("offline", lost);
    document.addEventListener("visibilitychange", check);
    return () => {
      on = false;
      clearInterval(timer);
      removeEventListener("online", check);
      removeEventListener("offline", lost);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return server;
}

/** The shopping list with no internet, from the copy on this device. Links here are plain ones: they load the page afresh, which is how you get back online. */
export function OfflineList() {
  useAppShell();
  const server = useServer();
  const online = server !== "offline";
  const { userId, lists, changes, problem } = useSaved();
  // until the server says who's signed in, this could be someone else, so it refuses these if they are
  useSync(userId);
  const [week, setWeek] = useState<string | null>(null);
  const saved = lists.find((l) => l.week === week) ?? lists[0];
  const list = saved && applyChanges(saved, changes);
  const edit = (e: Edit) => { if (userId !== null) change(userId, e); };

  function onExtra(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = String(new FormData(e.currentTarget).get("title") ?? "").trim();
    if (!title) return;
    edit({ kind: "add", title, done: false, at: Date.now() });
    e.currentTarget.reset();
  }

  return (
    <>
      <header className="topbar">
        <a href="/dashboard" className="brand"><img src="/header-chase.webp" alt="Budget for Your Belly" width={275} height={72} /></a>
      </header>
      <main className="page medium">
        <h1>{list ? "Shopping" : server === "signedOut" ? "You're signed out" : online ? "You're back online" : "You're offline"}</h1>
        <div className="note split" role="status">
          <span>
            {server === "signedOut" ? "Sign in to see your shopping list." : online ? <strong>You're back online.</strong> : list ? <><strong>You're offline.</strong> You can still use your shopping list.</> : "Your plan and budget need the internet. Check your connection and try again."}
            {changes.length > 0 && ` ${changes.length === 1 ? "1 change is" : `${changes.length} changes are`} saved on this device${server === "signedOut" || problem?.kind === "signin" ? ". Sign in to send them." : " and will be sent when you're online."}`}
            {problem?.kind === "error" && ` We couldn't send everything: ${problem.message}`}
          </span>
          {/* signed out, this goes to the sign-in page and then the list */}
          <a className="button small" href="/shopping">{server === "signedOut" ? "Sign in" : online ? "Open the full app" : "Try again"}</a>
        </div>
        {list && (
          <>
            {lists.length > 1 && (
              <div className="row" role="group" aria-label="Week">
                {[...lists].sort((a, b) => a.week.localeCompare(b.week)).map((l) => (
                  <button key={l.week} type="button" className={l.week === list.week ? "small" : "small secondary"} aria-pressed={l.week === list.week} onClick={() => setWeek(l.week)}>
                    {shortDate(l.week)} to {shortDate(addDays(l.week, 6))}
                  </button>
                ))}
              </div>
            )}
            <p className="muted">
              {lists.length === 1 && `${shortDate(list.week)} to ${shortDate(addDays(list.week, 6))}. `}
              Saved {new Date(list.savedAt).toLocaleString("en-GB", { weekday: "long", hour: "numeric", minute: "2-digit" })}. Changes made on another device since then won't show.
            </p>
            {list.checkLabels && <LabelWarning />}
            <Items items={list.items} marks={list.marks} week={list.week} edit={edit} fmt={(n) => money(n, list.currency)} />
            <section>
              <h2>Anything else</h2>
              <ul className="lines">
                {list.extras.map((t) => (
                  <li key={t.at} className={t.done ? "done" : ""}>
                    <label>
                      <input type="checkbox" checked={t.done} onChange={(e) => edit(tickExtra(t, e.target.checked))} />
                      <span>{t.title}</span>
                    </label>
                    {t.id < 0 && <button type="button" className="link quiet" aria-label={`Remove ${t.title}`} onClick={() => userId !== null && forgetExtra(userId, t.at)}>Remove</button>}
                  </li>
                ))}
              </ul>
              <form className="row" onSubmit={onExtra}>
                <input name="title" required maxLength={100} aria-label="Extra item" placeholder="Washing-up liquid" />
                <button className="secondary">Add item</button>
              </form>
            </section>
          </>
        )}
      </main>
    </>
  );
}

function Items({ items, marks, week, edit, fmt }: { items: SavedItem[]; marks: Record<string, string>; week: string; edit: (e: Edit) => void; fmt: (minor: number) => string }) {
  const mark = (item: string, state: "bought" | "have" | null) => edit({ kind: "mark", week, item, state });
  const atHome = (i: SavedItem) => i.stocked || marks[i.id] === "have";
  const toBuy = items.filter((i) => !atHome(i));
  const home = items.filter(atHome);
  const bought = toBuy.filter((i) => marks[i.id] === "bought");
  const total = (list: SavedItem[]) => fmt(list.reduce((sum, i) => sum + (i.cost ?? 0), 0));
  const line = (i: SavedItem) => (
    <li key={i.id} className={marks[i.id] === "bought" ? "done" : ""}>
      <label>
        <input type="checkbox" checked={marks[i.id] === "bought"} onChange={(e) => mark(i.id, e.target.checked ? "bought" : null)} />
        <span>{i.name}<small>{i.qty}</small></span>
      </label>
      <strong className="cost">{i.cost === null ? <small>No price</small> : fmt(i.cost)}</strong>
      {marks[i.id] !== "bought" && <button type="button" className="link quiet" aria-label={`I already have ${i.name}`} onClick={() => mark(i.id, "have")}>Have it</button>}
    </li>
  );
  return (
    <>
      {items.length === 0 && <p>There were no meals planned for this week, so there's nothing to buy for them.</p>}
      {toBuy.length > 0 && (
        <div className="trolley">
          <div className="split">
            <strong>{bought.length} of {toBuy.length} in the trolley</strong>
            <span><strong>{total(bought)}</strong> <small>of {total(toBuy)}</small></span>
          </div>
          <Meter value={bought.length} max={toBuy.length} label="Items in the trolley" />
        </div>
      )}
      {AISLES.map((aisle) => {
        const here = toBuy.filter((i) => i.aisle === aisle && marks[i.id] !== "bought");
        return here.length > 0 && (
          <section key={aisle}>
            <h2>{aisle} <small>{here.length} left</small></h2>
            <ul className="lines shop">{here.map(line)}</ul>
          </section>
        );
      })}
      {bought.length > 0 && (
        <section>
          <h2>In the trolley <small>{bought.length}</small></h2>
          <ul className="lines shop">{bought.map(line)}</ul>
        </section>
      )}
      {home.length > 0 && (
        <section>
          <h2>Already at home</h2>
          <ul className="lines">
            {home.map((i) => (
              <li key={i.id}>
                <span>{i.name}</span>
                {!i.stocked && <button type="button" className="link" aria-label={`Need to buy ${i.name}`} onClick={() => mark(i.id, null)}>Need to buy</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
