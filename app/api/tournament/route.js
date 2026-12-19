import { readEvent } from "../../../lib/event-store";
import { shortCache } from "../../../lib/short-cache.mjs";
import { readJson } from "../../../lib/json-store.mjs";
import { emptyRanks } from "../../../lib/ranks.mjs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const readPollSnapshot = shortCache(readEvent, 1000);
const readPollRanks = shortCache(() => readJson("ranks.json", emptyRanks), 1000);
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const since = searchParams.get("since");
  const ranksSince = searchParams.get("ranksSince");
  const [event, ranks] = await Promise.all([
    since === null ? readEvent() : readPollSnapshot(),
    ranksSince === null ? null : readPollRanks().catch(() => null),
  ]);
  const rankRevision = ranks?.revision ?? 0;
  if (ranks && rankRevision > Number(ranksSince)) {
    return Response.json({ ...event, ranks: { revision: rankRevision, players: ranks.players } }, { headers });
  }
  if (since === String(event.revision))
    return new Response(null, { status: 204, headers });
  return Response.json(event, { headers });
}
