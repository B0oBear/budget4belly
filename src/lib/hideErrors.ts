// Keeps the text of errors nobody wrote for people away from browsers and out of the logs. A failed query's message has the SQL and the values
// sent with it, and other messages can quote what they choked on. src/start.ts puts this around everything the server does.
import { createSerializationAdapter, isNotFound } from "@tanstack/react-router";
import { UserError, WENT_WRONG } from "./userError";

/** What cresslet puts before a database error's message. It can be added after the stack is made. */
const PREFIX = /^(?:migration \w+: )?(?:batch statement \d+: )?/;
/** SQLite's messages (and Cresslet's "binding error") with only names from our own tables in them, whole. Any other message could have a value in it. */
const PLAIN = /^(?:(?:UNIQUE|NOT NULL|FOREIGN KEY|CHECK) constraint failed(?:: \w+(?:\.\w+)?(?:, \w+\.\w+)*)?|no such (?:table|column): [\w.]+|table `?\w+`? already exists|(?:duplicate column name|table \w+ has no column named):? \w+|database (?:is locked|or disk is full|disk image is malformed)|attempt to write a readonly database|too many SQL variables|datatype mismatch|disk I\/O error|binding error \d+)(?:: SQLITE_\w+(?: \(extended: SQLITE_\w+\))?)?$/;
const NAME = /^\w+$/;
const FRAME = /^\s+at (?:[^()]+ \()?[^()\s]*:\d+:\d+\)?$/;

/** Where it was thrown. The stack starts with the message, which can have line breaks in it, so that's cut off by its length. */
function frames({ stack, name, message }: Error) {
  const thrown = message.replace(PREFIX, "");
  const at = NAME.test(name) ? (stack?.indexOf(thrown) ?? -1) : -1;
  return at < 0 ? [] : stack!.slice(at + thrown.length).split("\n").filter((l) => FRAME.test(l)).slice(0, 8).map((l) => l.trim());
}

/** What the logs say about an error: its type, code, SQL (values are "?" in it) and where it was thrown, then the same for its causes. Never its message. */
export function describe(error: unknown, depth = 0): string {
  if (!(error instanceof Error)) return `a thrown ${typeof error}`;
  const { name, message, cause, query, code, errcode } = error as Error & { query?: unknown; code?: unknown; errcode?: unknown };
  const says = [
    typeof query === "string" ? "failed query" : NAME.test(name) ? name : "Error",
    ...[code, errcode].filter((c) => typeof c === "number" || (typeof c === "string" && /^[A-Z][A-Z0-9_]*$/.test(c))),
    PREFIX.exec(message)?.[0].replace(/: $/, ""),
    PLAIN.exec(message.replace(PREFIX, ""))?.[0],
    typeof query === "string" && query.replace(/\s+/g, " ").slice(0, 500),
  ].filter(Boolean).join(", ");
  const lines = [says, ...frames(error).map((l) => `    ${l}`)];
  if (cause !== undefined && depth < 4) lines.push(`  caused by ${describe(cause, depth + 1)}`);
  return lines.join("\n");
}

/** Where React was in the page, which it logs after an error. */
const isInfo = (x: unknown) => typeof x === "object" && x !== null && Object.keys(x).join() === "componentStack";
/**
 * TanStack and React log some errors themselves, message and all, like the one for a request that isn't readable JSON, which quotes it. This makes
 * them log `describe` of whatever was thrown instead. Ones for people are left out: they aren't faults, or `hide` has logged what was behind them.
 */
export function plainLogs(to: Pick<Console, "error">) {
  const log = to.error.bind(to);
  to.error = (...said: unknown[]) => {
    if (!said.some((x) => x instanceof UserError)) log(...said.map((x, i) => ((i === 0 && typeof x === "string") || isInfo(x) ? x : describe(x))));
  };
}

/** What to throw instead of an error on its way to a browser. Logs it, unless it's meant to get there: a `UserError`, a redirect or a not-found. */
export function hide(error: unknown, where: string): unknown {
  if (error instanceof UserError || error instanceof Response || isNotFound(error)) return error;
  // in development the whole error is more use, and the values are only our own
  if (import.meta.env?.DEV) console.error(`${where}:`, error);
  else console.error(`${where}: ${describe(error)}`);
  return new UserError(WENT_WRONG);
}

/** The last check, as an error is written into a page or an answer: TanStack makes some after the middleware in src/start.ts, like one for a request it can't read. */
export const hiddenErrors = createSerializationAdapter({
  key: "hidden-error",
  test: (v: unknown): v is Error => v instanceof Error && !(v instanceof UserError),
  toSerializable: (e) => (hide(e, "Sending an answer") as UserError).message,
  fromSerializable: (message) => new Error(message),
});
