// The account menu's Profile page: who's signed in. Read-only for now.
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/profile")({
  head: () => ({ meta: [{ title: "Profile | Budget for Your Belly" }] }),
  component: Profile,
});

function Profile() {
  const { user } = Route.useRouteContext();
  return (
    <main className="page narrow">
      <h1>Profile</h1>
      <section className="card">
        <dl className="sum">
          <div><dt>Name</dt><dd>{user.name}</dd></div>
          <div><dt>Email</dt><dd>{user.email}</dd></div>
        </dl>
      </section>
      <p className="muted small">
        Your budget, currency and week start are in <Link to="/setup">Settings</Link>.
      </p>
    </main>
  );
}
