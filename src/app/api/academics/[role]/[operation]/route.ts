import { NextRequest, NextResponse } from "next/server";
import { academicIdentity, changeAcademics, readAcademics } from "@/features/academics/server";
import { isAcademicRole } from "@/features/academics/model";
import { missing, readAcademicMutation, readAcademicQuery } from "@/features/academics/validation";
import { appOrigin } from "@/features/auth/server";
import { RequestError } from "@/features/auth/validation";
import { readProgression } from "@/features/progression/server";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

type Route = { params: Promise<{ role: string; operation: string }> };

function failure(error: unknown) {
  if (error instanceof RequestError) {
    return NextResponse.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  }
  return NextResponse.json({ error: { code: "academics_unavailable", message: "Academic records are temporarily unavailable." } }, { status: 503 });
}

export async function GET(request: NextRequest, route: Route) {
  const auth = requestAuth(request);
  try {
    const { role, operation } = await route.params;
    if (!isAcademicRole(role)) throw missing();
    const identity = await academicIdentity(auth.client, role);
    if (operation === "progression" && role !== "teacher") {
      const data = await readProgression(auth.client, identity, role, request.nextUrl.searchParams);
      return auth.apply(NextResponse.json({ data }));
    }
    const query = readAcademicQuery(role, operation, request.nextUrl.searchParams);
    return auth.apply(NextResponse.json({ data: await readAcademics(identity, query) }));
  } catch (error) {
    return auth.apply(failure(error));
  }
}

export async function POST(request: NextRequest, route: Route) {
  const auth = requestAuth(request);
  try {
    const { role, operation } = await route.params;
    if (!isAcademicRole(role)) throw missing();
    if (request.headers.get("origin") !== appOrigin()) throw new RequestError(403, "origin", "This request origin is unavailable.");
    const identity = await academicIdentity(auth.client, role);
    const change = readAcademicMutation(role, operation, await readJsonBody(request));
    const data = await changeAcademics(auth.client, identity, change);
    const status = /_(create|enter)$/.test(change.action) ? 201 : 200;
    return auth.apply(NextResponse.json({ data }, { status }));
  } catch (error) {
    return auth.apply(failure(error));
  }
}
