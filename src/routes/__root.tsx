/// <reference types="vite/client" />
import {
  createRootRouteWithContext,
  HeadContent,
  Link,
  Outlet,
  redirect,
  Scripts,
  useLocation,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { AccountMenu } from "../components/AccountMenu";
import { TAB_ICONS } from "../components/icons";
import { installScript, useAppShell } from "../components/InstallApp";
import { OfflineList } from "../components/OfflineList";
import { hasUnsavedCode, UnsavedCode } from "../components/RecoveryCode";
import { ThemeToggle } from "../components/ui";
import { onDeleted, openFresh, showing, switched } from "../lib/fresh";
import { isOffline } from "../lib/offline";
import { forget, useOwner, useSync } from "../lib/offlineStore";
import { themeScript } from "../lib/themes";
import { UndoProvider } from "../components/Undo";
import { getUser, type User } from "../server/auth";
import css from "../styles.css?url";

export const Route = createRootRouteWithContext<{ user: User | null }>()({
  // runs on the server for the first page, then before each client navigation
  beforeLoad: async ({ location }) => {
    const user = await getUser();
    // someone else's pages could still be in memory. A recovery code covers them until it's saved, even if they press Back, and then the next page does this
    if (switched(user?.id ?? null) && !hasUnsavedCode()) throw redirect({ href: location.href, reloadDocument: true });
    return { user };
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      // the name under the icon on an iPhone
      { name: "apple-mobile-web-app-title", content: "Budget4Belly" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { title: "Budget for Your Belly" },
      { name: "description", content: "Plan a week of cheap, healthy meals and save what you don't spend." },
    ],
    links: [
      { rel: "stylesheet", href: css },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  shellComponent: Shell,
  component: Layout,
  notFoundComponent: () => (
    <main className="page narrow">
      <h1>Not found</h1>
      <p>
        That page doesn't exist. <Link to="/">Go home</Link>
      </p>
    </main>
  ),
  errorComponent: ErrorPage,
});

function Shell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        {/* the default themes' top bar, until useAppShell knows which theme is on. Not in head(), which keeps only one of each name */}
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#fff8ec" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#311416" />
        <script dangerouslySetInnerHTML={{ __html: installScript }} />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <UnsavedCode>{children}</UnsavedCode>
        <Scripts />
      </body>
    </html>
  );
}

const active = { activeProps: { className: "active" } };
const TABS = [
  { to: "/dashboard", label: "This week" }, { to: "/meals", label: "Meals" }, { to: "/recipes", label: "Recipes" },
  { to: "/shopping", label: "Shopping" }, { to: "/budget", label: "Budget" },
] as const;

/** The offline page has a header of its own, and is the same for everyone. */
function Layout() {
  return useLocation({ select: (l) => l.pathname }) === "/offline" ? <Outlet /> : <App />;
}

function App() {
  const { user } = Route.useRouteContext();
  const router = useRouter();
  useAppShell(!!user);
  useOwner(user?.id ?? null);
  useSync(user?.id ?? null, () => router.invalidate());
  const userId = user?.id ?? null;
  useEffect(() => {
    showing(userId);
    if (userId === null) return;
    // this tab may have saved something since the other one cleared the device
    return onDeleted(userId, () => { forget(userId); void openFresh("/"); });
  }, [userId]);
  return (
    <UndoProvider>
      <header className={user ? "topbar has-tabs" : "topbar"}>
        <Link to={user ? "/dashboard" : "/"} className="brand">
          <img src="/header-chase.webp" alt="Budget for Your Belly" width={275} height={72} />
        </Link>
        {user ? (
          // along the bottom of the screen on phones
          <nav aria-label="Main" className="tabs">
            {TABS.map((t) => <Link key={t.to} to={t.to} {...active}>{TAB_ICONS[t.to]}{t.label}</Link>)}
          </nav>
        ) : (
          <nav aria-label="Account">
            <Link to="/login" {...active}>Sign in</Link>
            <Link to="/signup" className="button small">Sign up</Link>
          </nav>
        )}
        <div className="topbar-end">
          {user ? <AccountMenu user={user} /> : <ThemeToggle />}
        </div>
      </header>
      <Outlet />
    </UndoProvider>
  );
}

function ErrorPage({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  if (isOffline(error)) return <OfflineList />;
  return (
    <main className="page narrow">
      <h1>Something went wrong</h1>
      <p className="error">{error instanceof Error ? error.message : String(error)}</p>
      <button
        onClick={() => {
          reset();
          router.invalidate();
        }}
      >
        Try again
      </button>
    </main>
  );
}
