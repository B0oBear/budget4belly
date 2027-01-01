import type { ReactNode } from "react";

const icon = (paths: ReactNode) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>
);

/** For the tabs along the bottom on phones. */
export const TAB_ICONS = {
  "/dashboard": icon(<path d="M4 11 12 4l8 7v9H4z" />),
  "/meals": icon(<path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 3c-2 1-3 4-3 7h3zM17 10v11" />),
  "/recipes": icon(<path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM9 8h6M9 12h6" />),
  "/shopping": icon(<><path d="M3 4h3l2 11h10l2-8H7" /><circle cx="9" cy="19" r="1.5" /><circle cx="17" cy="19" r="1.5" /></>),
  "/kitchen": icon(<path d="M6 3h12v18H6zM6 10h12M9 6v1.5M9 13v3" />),
  "/budget": icon(<path d="M4 7h16v12H4zM4 7l11-3v3M15 13h2" />),
};
