import { NextRequest, NextResponse } from "next/server";
import { academicIdentity } from "@/features/academics/server";
import { invalid, RequestError } from "@/features/auth/validation";
import { hackathonOperation, hackathonsUnavailable, readOpportunity } from "@/features/hackathons/server";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

async function handle(request: NextRequest) {
  const auth = requestAuth(request);
  const json = (payload: unknown, status = 200) => auth.apply(NextResponse.json(payload, { status }));
  try {
    const identity = await academicIdentity(auth.client, "administrator");
    if (request.nextUrl.search) invalid("Unexpected query parameters.");
    if (request.method === "GET") return json({ data: await hackathonOperation(identity, "administrator") });
    const input = readOpportunity(await readJsonBody(request, 16384, "The opportunity form is too large."));
    return json({ data: await hackathonOperation(identity, "save", input) });
  } catch (error) {
    const detail = error instanceof RequestError ? error : hackathonsUnavailable();
    return json({ error: { code: detail.code, message: detail.message } }, detail.status);
  }
}

export { handle as GET, handle as PUT };
