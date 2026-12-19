import Link from "next/link";
import { redirect } from "next/navigation";
import { authConfigured, getSession } from "../../auth";
import { isAdminSession } from "../../lib/admin-policy";
import LoginForm from "./login-form";
export const dynamic = "force-dynamic";
export default async function SignInPage() {
  if (isAdminSession(await getSession())) redirect("/admin");
  return (
    <main className="account-page">
      <Link className="footer-logo" href="/">
        Paki Gang<span> / VALORANT</span>
      </Link>
      <section className="account-card">
        <span className="eyebrow">Organizer access</span>
        <h1>Admin sign in</h1>
        <p>
          Use your administrator username and password. You do not need an
          account to follow the tournament.
        </p>
        {authConfigured() ? (
          <LoginForm />
        ) : (
          <p className="panel-notice">
            Create the first admin on the server with{" "}
            <code>npm run admin:create</code>, then restart the app.
          </p>
        )}
        <Link className="back-link account-back" href="/">
          <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span>Back to tournament</span>
        </Link>
      </section>
    </main>
  );
}
