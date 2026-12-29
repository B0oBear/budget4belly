/** An error whose message is written for people. Any other kind that happens on the server reaches them as `WENT_WRONG` (lib/hideErrors.ts). */
export class UserError extends Error {}

export const WENT_WRONG = "Something went wrong. Try again in a minute.";
