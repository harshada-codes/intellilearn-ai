import { NextRequest, NextResponse } from "next/server";
import { academicIdentity } from "@/features/academics/server";
import { invalid, RequestError } from "@/features/auth/validation";
import { readBookmark } from "@/features/hackathons/server";
import { internshipOperation, internshipsUnavailable } from "@/features/internships/server";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

async function handle(request: NextRequest) {
  const auth = requestAuth(request);
  const json = (payload: unknown, status = 200) => auth.apply(NextResponse.json(payload, { status }));
  try {
    const identity = await academicIdentity(auth.client, "student");
    if (request.nextUrl.search) invalid("Unexpected query parameters.");
    if (request.method === "GET") return json({ data: await internshipOperation(identity, "student") });
    const input = readBookmark(await readJsonBody(request, 1024, "The bookmark request is too large."));
    return json({ data: await internshipOperation(identity, "bookmark", input) });
  } catch (error) {
    const detail = error instanceof RequestError ? error : internshipsUnavailable();
    return json({ error: { code: detail.code, message: detail.message } }, detail.status);
  }
}

export { handle as GET, handle as PUT };
