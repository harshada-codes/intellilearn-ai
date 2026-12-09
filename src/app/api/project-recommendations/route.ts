import { NextRequest, NextResponse } from "next/server";
import { academicIdentity } from "@/features/academics/server";
import { invalid, RequestError } from "@/features/auth/validation";
import { projectRecommendationsUnavailable, readProjectChange, savedProjects } from "@/features/project-recommendations/server";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

async function handle(request: NextRequest) {
  const auth = requestAuth(request);
  const json = (payload: unknown, status = 200) => auth.apply(NextResponse.json(payload, { status }));
  try {
    const identity = await academicIdentity(auth.client, "student");
    if (request.nextUrl.search) invalid("Project progress does not take query parameters.");
    const change = request.method === "PUT"
      ? readProjectChange(await readJsonBody(request, 2048, "The project update is too large."))
      : undefined;
    const projects = await savedProjects(identity, change);
    return json({ data: change ? projects[0] : projects });
  } catch (error) {
    const detail = error instanceof RequestError ? error : projectRecommendationsUnavailable();
    return json({ error: { code: detail.code, message: detail.message } }, detail.status);
  }
}

export { handle as GET, handle as PUT };
