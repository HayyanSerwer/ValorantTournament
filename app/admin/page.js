import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "../../auth";
import { isAdminSession } from "../../lib/admin-policy";
import { readEvent } from "../../lib/event-store";
import { logout } from "../auth-actions";
import EventEditor from "./event-editor";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getSession();
  if (!session) redirect("/signin");
  if (!isAdminSession(session))
    return (
      <main className="account-page">
        <section className="account-card">
          <h1>Admin access only.</h1>
          <p>
            Your account can browse the public tournament but cannot change
            event details.
          </p>
          <Link className="back-link account-back" href="/">
            <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>Back to tournament</span>
          </Link>
          <form action={logout}>
            <button className="button secondary">Sign out</button>
          </form>
        </section>
      </main>
    );
  return <EventEditor event={await readEvent()} username={session.user.name} />;
}
