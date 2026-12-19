import Tournament from "./tournament";
import { getSession } from "../auth";
import { isAdminSession } from "../lib/admin-policy";
import { readEvent } from "../lib/event-store";
import { readJson } from "../lib/json-store.mjs";
import { emptyRanks } from "../lib/ranks.mjs";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [event, session, ranks] = await Promise.all([
    readEvent(),
    getSession(),
    readJson("ranks.json", emptyRanks).catch(() => emptyRanks),
  ]);
  return (
    <Tournament
      event={event}
      ranks={ranks.players}
      signedIn={Boolean(session?.user)}
      isAdmin={isAdminSession(session)}
    />
  );
}
