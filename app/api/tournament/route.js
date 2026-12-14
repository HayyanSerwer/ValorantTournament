import { readEvent } from "../../../lib/event-store";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET(request) {
  const event = await readEvent();
  // Pollers send the revision they already have; answer "unchanged" cheaply.
  const since = new URL(request.url).searchParams.get("since");
  if (since !== null && since === String(event.revision))
    return new Response(null, { status: 204, headers });
  return Response.json(event, { headers });
}
