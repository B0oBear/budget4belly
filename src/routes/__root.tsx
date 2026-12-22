/// <reference types="vite/client" />
import {
  createRootRouteWithContext,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ThemeToggle } from "../components/ui";
import { getUser, signOut, type User } from "../server/auth";
import css from "../styles.css?url";

export const Route = createRootRouteWithContext<{ user: User | null }>()({
  // runs on the server for the first page, then before each client navigation
  beforeLoad: async () => ({ user: await getUser() }),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Budget for Your Belly" },
      { name: "description", content: "Plan a week of cheap, healthy meals and save what you don't spend." },
    ],
    links: [
      { rel: "stylesheet", href: css },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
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

// before first paint, so a saved theme doesn't flash the other one
const themeScript = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

function Shell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

const active = { activeProps: { className: "active" } };

function Layout() {
  const { user } = Route.useRouteContext();
  const router = useRouter();
  return (
    <>
      <header className="topbar">
        <Link to={user ? "/dashboard" : "/"} className="brand">
          <img src="/favicon.svg" alt="" width={44} height={44} />
          Budget for Your Belly
        </Link>
        {user ? (
          <nav aria-label="Main">
            <Link to="/dashboard" {...active}>This week</Link>
            <Link to="/meals" {...active}>Meals</Link>
            <Link to="/recipes" {...active}>Recipes</Link>
            <Link to="/shopping" {...active}>Shopping</Link>
            <Link to="/budget" {...active}>Budget</Link>
          </nav>
        ) : (
          <nav aria-label="Account">
            <Link to="/login" {...active}>Sign in</Link>
            <Link to="/signup" className="button small">Sign up</Link>
          </nav>
        )}
        <ThemeToggle />
      </header>
      <Outlet />
      {user && (
        <footer className="footer">
          <div className="row">
            <Link to="/food">Food needs</Link>
            <Link to="/setup">Settings</Link>
            {user.owner && <Link to="/prices">Prices</Link>}
            <button
              className="link"
              onClick={async () => {
                await signOut();
                await router.invalidate();
                await router.navigate({ to: "/" });
              }}
            >
              Sign out
            </button>
          </div>
        </footer>
      )}
    </>
  );
}

function ErrorPage({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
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
