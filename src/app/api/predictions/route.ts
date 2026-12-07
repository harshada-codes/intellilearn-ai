import { NextRequest, NextResponse } from "next/server";
import { academicIdentity } from "@/features/academics/server";
import { enforceLimit } from "@/features/auth/server";
import { invalid, readUuid, RequestError } from "@/features/auth/validation";
import { readPrediction, registrations, requestPrediction } from "@/features/predictions/server";
import { readForecastRequest } from "@/features/predictions/validation";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

function failure(error: unknown) {
  const detail = error instanceof RequestError ? error :
    new RequestError(503, "predictions_unavailable", "Prediction information is temporarily unavailable.");
  return NextResponse.json({ error: { code: detail.code, message: detail.message } }, { status: detail.status });
}

export async function GET(request: NextRequest) {
  const auth = requestAuth(request);
  try {
    const identity = await academicIdentity(auth.client, "student");
    const params = request.nextUrl.searchParams;
    if ([...params.keys()].some((key) => key !== "registrationId") || params.getAll("registrationId").length > 1) {
      invalid("Choose one subject registration.");
    }
    const registration = params.get("registrationId");
    const data = registration === null ? await registrations(identity) : await readPrediction(identity, readUuid(registration));
    return auth.apply(NextResponse.json({ data }));
  } catch (error) {
    return auth.apply(failure(error));
  }
}

export async function POST(request: NextRequest) {
  const auth = requestAuth(request);
  try {
    const identity = await academicIdentity(auth.client, "student");
    const change = readForecastRequest(await readJsonBody(request));
    await enforceLimit("subject_prediction", identity.user);
    const data = await requestPrediction(identity, change.registration, change.requestId);
    return auth.apply(NextResponse.json({ data }));
  } catch (error) {
    return auth.apply(failure(error));
  }
}
