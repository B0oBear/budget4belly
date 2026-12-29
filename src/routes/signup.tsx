import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { AuthForm } from "../components/AuthForm";
import { signUp } from "../server/auth";

export const Route = createFileRoute("/signup")({
  beforeLoad: ({ context }) => {
    if (context.user) throw redirect({ to: "/dashboard" });
  },
  head: () => ({ meta: [{ title: "Sign up" }] }),
  component: () => (
    <AuthForm
      title="Create an account"
      action="Sign up"
      submit={signUp}
      redirect="/food"
      saved="Your account has been created."
      fields={[
        { name: "name", label: "Name", type: "text", autoComplete: "name" },
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Password (8+ characters)", type: "password", autoComplete: "new-password", minLength: 8 },
      ]}
      extra={<p><Link to="/privacy">What we keep about you, and why</Link></p>}
      alt={{ text: "Already have an account?", to: "/login", label: "Sign in" }}
    />
  ),
});
