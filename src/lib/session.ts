// What kv keeps about a session, and whether it still counts. No Cresslet bindings here, so tests can import it.

/**
 * `from`: the account's `sessionsFrom` when they proved who they are. A new password moves that, which ends the session. `at`: when they signed in,
 * which is checked instead in sessions from before `from`. `renewed`: when its 30 days last started again. Older sessions can be missing any of them.
 */
export type Session = { userId: number; from?: number; at?: number; renewed?: number };

/** Whether it's for the account's password now, going by the account's `sessionsFrom`. */
export const sessionCounts = (session: Session, sessionsFrom: number) =>
  session.from === undefined ? (session.at ?? 0) >= sessionsFrom : session.from === sessionsFrom;
