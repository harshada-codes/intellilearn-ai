import { NextRequest, NextResponse } from "next/server";
import { academicIdentity } from "@/features/academics/server";
import { RequestError, readUuid } from "@/features/auth/validation";
import { changeTarget, readTargets, readWeakAreas, resourceUnavailable, unavailable } from "@/features/weak-areas/server";
import { allowQuery, readTargetChange } from "@/features/weak-areas/validation";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

type Route = { params: Promise<{ operation?: string[] }> };

function failure(error: unknown) {
  const detail = error instanceof RequestError ? error : unavailable();
  return NextResponse.json({ error: { code: detail.code, message: detail.message } }, { status: detail.status });
}

export async function GET(request: NextRequest, route: Route) {
  const auth = requestAuth(request);
  try {
    const { operation = [] } = await route.params;
    const params = request.nextUrl.searchParams;
    if (operation.length === 0) {
      const identity = await academicIdentity(auth.client, "student");
      allowQuery(params, ["registrationId"]);
      const id = params.get("registrationId");
      const data = id === null ? await readWeakAreas(identity) : await readWeakAreas(identity, readUuid(id));
      return auth.apply(NextResponse.json({ data }));
    }
    if (operation.length === 1 && operation[0] === "teacher") {
      const identity = await academicIdentity(auth.client, "teacher");
      allowQuery(params, ["assignmentId", "registrationId"]);
      const data = await readWeakAreas(identity, readUuid(params.get("registrationId")), readUuid(params.get("assignmentId")));
      return auth.apply(NextResponse.json({ data }));
    }
    if (operation.length === 1 && operation[0] === "targets") {
      const identity = await academicIdentity(auth.client, "administrator");
      allowQuery(params, ["divisionId", "subjectId"]);
      const data = await readTargets(identity, readUuid(params.get("divisionId")), readUuid(params.get("subjectId")));
      return auth.apply(NextResponse.json({ data }));
    }
    throw resourceUnavailable();
  } catch (error) {
    return auth.apply(failure(error));
  }
}

export async function POST(request: NextRequest, route: Route) {
  const auth = requestAuth(request);
  try {
    const { operation = [] } = await route.params;
    if (operation.length !== 1 || operation[0] !== "targets") throw resourceUnavailable();
    const identity = await academicIdentity(auth.client, "administrator");
    allowQuery(request.nextUrl.searchParams, []);
    const change = readTargetChange(await readJsonBody(request));
    const data = await changeTarget(identity, change);
    return auth.apply(NextResponse.json({ data }, { status: change.action === "create" ? 201 : 200 }));
  } catch (error) {
    return auth.apply(failure(error));
  }
}
