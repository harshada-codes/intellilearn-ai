import { NextRequest, NextResponse } from "next/server";
import { academicIdentity } from "@/features/academics/server";
import { enforceLimit } from "@/features/auth/server";
import { RequestError } from "@/features/auth/validation";
import { changePredictionSettings } from "@/features/predictions/server";
import { readModelChange } from "@/features/predictions/validation";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const auth = requestAuth(request);
  try {
    const identity = await academicIdentity(auth.client, "administrator");
    const change = readModelChange(await readJsonBody(request));
    await enforceLimit("prediction_management", identity.user);
    const data = await changePredictionSettings(identity, change);
    return auth.apply(NextResponse.json({ data }));
  } catch (error) {
    const detail = error instanceof RequestError ? error :
      new RequestError(503, "predictions_unavailable", "Model management is temporarily unavailable.");
    return auth.apply(NextResponse.json({ error: { code: detail.code, message: detail.message } }, { status: detail.status }));
  }
}
