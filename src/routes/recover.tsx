import { createFileRoute, redirect } from "@tanstack/react-router";
import { AuthForm } from "../components/AuthForm";
import { recoverAccount } from "../server/auth";

export const Route = createFileRoute("/recover")({
  beforeLoad: ({ context }) => {
    if (context.user) throw redirect({ to: "/profile" });
  },
  head: () => ({ meta: [{ title: "Reset your password | Budget for Your Belly" }] }),
  component: () => (
    <AuthForm
      title="Reset your password"
      intro={<p className="muted">Use the last recovery code we gave you: when you signed up, changed or reset your password, or made one on your Profile page. You'll get a new code afterwards, because each one works once. No code? Ask whoever runs this app for a one-time code, and use it here.</p>}
      action="Set new password"
      submit={recoverAccount}
      redirect="/dashboard"
      saved="Your password has been changed."
      fields={[
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "code", label: "Recovery code", type: "text", autoComplete: "off", hint: "20 letters and numbers. Capitals and dashes don't matter." },
        { name: "password", label: "New password (8+ characters)", type: "password", autoComplete: "new-password", minLength: 8 },
      ]}
      alt={{ text: "Remembered it?", to: "/login", label: "Sign in" }}
    />
  ),
});
