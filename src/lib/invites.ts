// Invite links: the owner makes them on /profile (components/Invites.tsx) and people open them at /signup.

/** How long an invite works for. */
export const INVITE_DAYS = 7;

/** The code goes after the "#", which browsers don't send, so it isn't in the logs of visits. */
export const inviteLink = (origin: string, code: string) => `${origin}/signup#${code}`;

export const inviteText = (link: string) =>
  `I'd like to invite you to Budget for Your Belly, which plans a week of cheap, healthy meals to fit your budget. Open this link to make your account:\n\n${link}\n\nIt's just for you: it works once, for ${INVITE_DAYS} days.`;

/** Opens a new message in the owner's own email app: this app can't send any. */
export const inviteMail = (email: string, link: string) =>
  `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Your invite to Budget for Your Belly")}&body=${encodeURIComponent(inviteText(link).replace(/\n/g, "\r\n"))}`;
