import Tournament from "./tournament";
import { getSession } from "../auth";
import { isAdminSession } from "../lib/admin-policy";
import { readEvent } from "../lib/event-store";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [event, session] = await Promise.all([readEvent(), getSession()]);
  return (
    <Tournament
      event={event}
      signedIn={Boolean(session?.user)}
      isAdmin={isAdminSession(session)}
    />
  );
}
