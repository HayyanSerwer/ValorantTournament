import { getSession } from "../auth";
import { isAdminSession } from "../lib/admin-policy";
import { readEvent } from "../lib/event-store";
import { readJson } from "../lib/json-store.mjs";
import { emptyRanks } from "../lib/ranks.mjs";

// Everything the public pages need, read fresh on every request.
export async function loadPage() {
  const [event, session, ranks] = await Promise.all([
    readEvent(),
    getSession(),
    readJson("ranks.json", emptyRanks).catch(() => null),
  ]);
  return {
    event,
    ranks,
    signedIn: Boolean(session?.user),
    isAdmin: isAdminSession(session),
  };
}
