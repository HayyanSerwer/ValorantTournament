import Link from "next/link";
import { redirect } from "next/navigation";
import { authConfigured, getSession } from "../../auth";
import { isAdminSession } from "../../lib/admin-policy";
import { login, logout } from "../auth-actions";

export default async function SignInPage({ searchParams }) {
  const params = await searchParams;
  const session = await getSession();
  if (isAdminSession(session)) redirect("/admin");
  const configured = authConfigured();
  return (
    <main className="account-page">
      <Link className="footer-logo" href="/">
        PAKI GANG / VALORANT
      </Link>
      <section className="account-card">
        <span className="eyebrow">ACCOUNT ACCESS</span>
        <h1>{session ? "You’re signed in." : "Sign in"}</h1>
        <p>
          The tournament is public. Sign-in is optional and is only needed to
          access organizer tools.
        </p>
        {params.error && (
          <p className="form-message error" role="alert">
            Sign-in could not be completed. Use a verified Google account and
            try again.
          </p>
        )}
        {session ? (
          <>
            <p>This account does not have admin access.</p>
            <form action={logout}>
              <button className="button secondary">Sign out</button>
            </form>
          </>
        ) : configured ? (
          <form action={login}>
            <button className="button primary">
              Continue with Google <span>↗</span>
            </button>
          </form>
        ) : (
          <p className="panel-notice">
            Google sign-in is not configured yet. The organizer needs to add the
            Google OAuth credentials before admin access is available.
          </p>
        )}
        <Link className="account-back" href="/">
          ← Continue to tournament
        </Link>
      </section>
    </main>
  );
}
