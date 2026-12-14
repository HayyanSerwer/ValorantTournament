import { handlers, authConfigured } from "../../../../auth";

function unavailable() {
  return Response.json(
    { error: "Google sign-in is not configured." },
    { status: 503 },
  );
}
export async function GET(request) {
  return authConfigured() ? handlers.GET(request) : unavailable();
}
export async function POST(request) {
  return authConfigured() ? handlers.POST(request) : unavailable();
}
