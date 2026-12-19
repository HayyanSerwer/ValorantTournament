import { readEvent } from "../../../lib/event-store";
import { shortCache } from "../../../lib/short-cache.mjs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const readPollSnapshot = shortCache(readEvent, 1000);
export async function GET(request) {
  const since = new URL(request.url).searchParams.get("since");
  const event = since === null ? await readEvent() : await readPollSnapshot();
  if (since !== null && since === String(event.revision))
    return new Response(null, { status: 204, headers });
  return Response.json(event, { headers });
}
