import { NextRequest, NextResponse } from "next/server";
import { RequestError } from "@/features/auth/validation";
import { changeInstitution, institutionalList, institutionIdentity, teacherAllocations } from "@/features/institution/server";
import { adminList, missing, parseList, parseMutation } from "@/features/institution/validation";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

type Route = { params: Promise<{ segments: string[] }> };

function failure(error: unknown) {
  const known = error instanceof RequestError;
  return NextResponse.json({
    error: known ? { code: error.code, message: error.message } : {
      code: "institution_unavailable", message: "Institutional records are temporarily unavailable. Try again shortly.",
    },
  }, { status: known ? error.status : 503 });
}

export async function GET(request: NextRequest, route: Route) {
  const auth = requestAuth(request);
  try {
    const [area, resource, ...extra] = (await route.params).segments;
    if (extra.length) throw missing();
    if (area === "me" && resource === "assignments") {
      const identity = await institutionIdentity(auth.client, "teacher");
      const { offset } = parseList("mine", request.nextUrl.searchParams);
      return auth.apply(NextResponse.json({ data: await teacherAllocations(auth.client, identity, offset) }));
    }
    if (area !== "admin") throw missing();
    const identity = await institutionIdentity(auth.client, "administrator");
    const list = adminList(resource);
    const query = parseList(list, request.nextUrl.searchParams);
    return auth.apply(NextResponse.json({ data: await institutionalList(auth.client, identity, list, query) }));
  } catch (error) {
    return auth.apply(failure(error));
  }
}

async function mutate(request: NextRequest, route: Route) {
  const auth = requestAuth(request);
  try {
    const [area, ...path] = (await route.params).segments;
    if (area !== "admin") throw missing();
    const identity = await institutionIdentity(auth.client, "administrator");
    const change = parseMutation(request.method, path, await readJsonBody(request));
    const data = await changeInstitution(identity, change);
    return auth.apply(NextResponse.json({ data }, { status: change.status }));
  } catch (error) {
    return auth.apply(failure(error));
  }
}

export const POST = mutate;
export const PATCH = mutate;
