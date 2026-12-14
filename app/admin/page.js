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
          <Link className="account-back" href="/">
            ← Back to tournament
          </Link>
          <form action={logout}>
            <button className="button secondary">Sign out</button>
          </form>
        </section>
      </main>
    );
  const event = await readEvent();
  return (
    <main className="admin-page site-container">
      <header className="admin-heading">
        <div>
          <Link className="account-back" href="/">
            ← Back to tournament
          </Link>
          <h1>Tournament admin</h1>
          <p>Signed in as {session.user.email}</p>
        </div>
        <form action={logout}>
          <button className="button secondary">Sign out</button>
        </form>
      </header>
      <EventEditor event={event} />
    </main>
  );
}
