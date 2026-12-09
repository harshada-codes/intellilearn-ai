import { NextRequest, NextResponse } from "next/server";
import { contextFor, requireIdentity } from "@/features/auth/server";
import { invalid, RequestError } from "@/features/auth/validation";
import { placementOperation, placementUnavailable, readPlacementChange } from "@/features/placements/server";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

async function handle(request: NextRequest) {
  const auth = requestAuth(request);
  const json = (payload: unknown, status = 200) => auth.apply(NextResponse.json(payload, { status }));
  try {
    const identity = await requireIdentity(auth.client);
    const context = await contextFor(identity);
    if (!context) throw new RequestError(401, "unauthenticated", "Sign in to continue.");
    if (context.role !== "recruiter" && context.role !== "placement_officer" && context.role !== "administrator") {
      throw new RequestError(403, "forbidden", "You do not have access to this action.");
    }
    if (request.nextUrl.search) invalid("Unexpected query parameters.");
    if (request.method === "GET") return json({ data: await placementOperation(identity, "manage") });
    const change = readPlacementChange(await readJsonBody(request, 16384, "The placement request is too large."),
      context.role === "recruiter");
    return json({ data: await placementOperation(identity, change.action, change.data) });
  } catch (error) {
    const detail = error instanceof RequestError ? error : placementUnavailable();
    return json({ error: { code: detail.code, message: detail.message } }, detail.status);
  }
}

export { handle as GET, handle as PUT };
