import { NextRequest, NextResponse } from "next/server";
import { academicIdentity } from "@/features/academics/server";
import { invalid, RequestError } from "@/features/auth/validation";
import { skillGapUnavailable, skillGapWorkspace } from "@/features/skill-gap/server";
import { readSkillGapPreferences } from "@/features/skill-gap/validation";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

async function handle(request: NextRequest) {
  const auth = requestAuth(request);
  const json = (payload: unknown, status = 200) => auth.apply(NextResponse.json(payload, { status }));
  try {
    const identity = await academicIdentity(auth.client, "student");
    if (request.nextUrl.search) invalid("This skill profile does not take query parameters.");
    const input = request.method === "PUT"
      ? readSkillGapPreferences(await readJsonBody(request, 8192, "The skill profile form is too large."))
      : undefined;
    return json({ data: await skillGapWorkspace(identity, input) });
  } catch (error) {
    const detail = error instanceof RequestError ? error : skillGapUnavailable();
    return json({ error: { code: detail.code, message: detail.message } }, detail.status);
  }
}

export { handle as GET, handle as PUT };
