import "server-only";

import { operatorClient, type Identity } from "@/features/auth/server";
import { isUuid, RequestError } from "@/features/auth/validation";
import type { Json } from "@/lib/supabase/database.types";
import { predictionStatuses, type Factors, type ModelAdministration, type Registration, type StudentPrediction } from "./model";
import type { readModelChange } from "./validation";

const digestPattern = /^[a-f0-9]{64}$/;
const versionPattern = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

function unavailable() {
  return new RequestError(503, "predictions_unavailable", "The prediction service is temporarily unavailable.");
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function databaseError(error: { code: string; message: string } | null) {
  if (!error) return;
  if (error.code === "42501") throw new RequestError(403, "forbidden", "You cannot access this prediction operation.");
  if (error.code === "P0002") throw new RequestError(404, "prediction_scope_missing", "The selected record is unavailable.");
  if (["23505", "55P03", "40P01", "40001"].includes(error.code) ||
    (error.code === "23514" && ["request_conflict", "snapshot_changed", "model_ineligible", "model_incompatible"].includes(error.message))) {
    const messages: Record<string, string> = {
      model_ineligible: "This model is not eligible for institutional activation.",
      model_incompatible: "This model has no compatible verified subject and prediction window.",
      snapshot_changed: "The academic snapshot changed. Refresh the status and try again.",
      request_conflict: "This request was already used for a different operation.",
    };
    throw new RequestError(409, Object.hasOwn(messages, error.message) ? error.message : "prediction_conflict",
      messages[error.message] ?? "This operation conflicts with a concurrent or existing record. Refresh and try again.");
  }
  if (["23514", "23502", "23503", "22007", "22008", "22023", "22P02"].includes(error.code)) {
    throw new RequestError(400, "invalid_prediction_input", "Check the verified offering, observation window, and source values.");
  }
  throw unavailable();
}

function serviceOrigin() {
  try {
    const origin = process.env.INTELLILEARN_ML_URL ?? "http://127.0.0.1:8765";
    const url = new URL(origin);
    const token = process.env.INTELLILEARN_ML_TOKEN;
    if (url.protocol === "http:" && url.hostname === "127.0.0.1" && url.origin === origin && token && /^[!-~]{32,256}$/.test(token)) {
      return { origin, token };
    }
  } catch {
    // Bad local configuration is reported through the regular service unavailable state.
  }
  throw unavailable();
}

async function service(path: string, body?: Record<string, unknown>) {
  const { origin, token } = serviceOrigin();
  try {
    const response = await fetch(origin + path, {
      method: body ? "POST" : "GET", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
      headers: { authorization: "Bearer " + token, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status === 503) {
      const status = object(await response.json())?.detail;
      if (status === "model_unavailable") throw new RequestError(503, "model_unavailable", "No compatible validated model is available.");
    }
    if (!response.ok) throw unavailable();
    const data = object(await response.json());
    if (!data) throw unavailable();
    return data;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw unavailable();
  }
}

function actor(identity: Identity) {
  return { p_actor: identity.user, p_session: identity.session };
}

async function studentRead(identity: Identity, registration?: string, prepare = false) {
  const { data, error } = await operatorClient().rpc("prediction_student", {
    ...actor(identity), p_registration: registration, p_prepare: prepare,
  });
  databaseError(error);
  return data;
}

export async function registrations(identity: Identity) {
  const response = await studentRead(identity);
  if (!Array.isArray(response)) throw unavailable();
  return response as Registration[];
}

export async function readPrediction(identity: Identity, registration: string) {
  const data = object(await studentRead(identity, registration));
  if (!data || !predictionStatuses.some((status) => data.status === status) || typeof data.modelAvailable !== "boolean" ||
    !Array.isArray(data.history)) throw unavailable();
  return data as StudentPrediction;
}

function count(value: unknown, maximum: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= maximum;
}

function forecastFactors(value: unknown): Factors {
  const data = object(value);
  if (!data) throw unavailable();
  const { scoredMarks, absentMarks, unavailableMarks, missingMarks, attendedSessions, expectedSessions,
    attendanceObservedDays, attendanceNoSessionsDays, priorResultUsed } = data;
  if (!count(scoredMarks, 64) || !count(absentMarks, 64) || !count(unavailableMarks, 64) || !count(missingMarks, 64) ||
    scoredMarks < 1 || scoredMarks + absentMarks + unavailableMarks + missingMarks > 64 ||
    !count(attendedSessions, 256_000) || !count(expectedSessions, 256_000) || attendedSessions > expectedSessions ||
    !count(attendanceObservedDays, 256) || !count(attendanceNoSessionsDays, attendanceObservedDays) ||
    typeof priorResultUsed !== "boolean") throw unavailable();
  return { scoredMarks, absentMarks, unavailableMarks, missingMarks, attendedSessions, expectedSessions,
    attendanceObservedDays, attendanceNoSessionsDays, priorResultUsed };
}

export async function requestPrediction(identity: Identity, registration: string, requestId: string) {
  const snapshot = object(await studentRead(identity, registration, true));
  if (!snapshot || !predictionStatuses.some((status) => status === snapshot.status)) throw unavailable();
  if (snapshot.status !== "ready") return readPrediction(identity, registration);
  const { modelVersion, modelId, window, manifestSha256, scope, observations, inputDigest } = snapshot;
  if (typeof modelVersion !== "string" || !versionPattern.test(modelVersion) || !isUuid(modelId) || !isUuid(window) ||
    typeof manifestSha256 !== "string" || !digestPattern.test(manifestSha256) || typeof inputDigest !== "string" ||
    !digestPattern.test(inputDigest) || !object(scope) || !object(observations)) throw unavailable();
  const result = await service("/v1/predict", {
    contractVersion: 1, featureSchema: 1, target: "final_subject_mark", modelVersion, manifestSha256, scope, observations,
  });
  if (result.status === "insufficient_data" || result.status === "incompatible_inputs") {
    return { ...await readPrediction(identity, registration), status: result.status } as StudentPrediction;
  }
  if (result.status !== "available" || result.modelVersion !== modelVersion || result.featureSchema !== 1 ||
    typeof result.estimate !== "number" || !Number.isFinite(result.estimate) || result.estimate < 0 || result.estimate > 100) throw unavailable();
  const { error } = await operatorClient().rpc("prediction_save", {
    ...actor(identity), p_registration: registration, p_request: requestId, p_window: window, p_model: modelId,
    p_digest: inputDigest, p_estimate: result.estimate, p_factors: forecastFactors(result.factors),
  });
  databaseError(error);
  return readPrediction(identity, registration);
}

export async function readModelAdministration(identity: Identity) {
  const { data, error } = await operatorClient().rpc("prediction_admin", {
    ...actor(identity), p_action: "list", p_input: {},
  });
  databaseError(error);
  const projection = object(data);
  if (!projection || !["models", "windows", "divisions", "subjects"].every((key) => Array.isArray(projection[key]))) throw unavailable();
  return projection as ModelAdministration;
}

export async function changePredictionSettings(identity: Identity, change: ReturnType<typeof readModelChange>) {
  let input: Json = change.input;
  if ((change.action === "stage" || change.action === "activate") && "modelVersion" in change.input) {
    const model = await service("/v1/models/" + encodeURIComponent(change.input.modelVersion));
    const manifest = object(model.manifest);
    if (manifest?.version !== change.input.modelVersion || typeof model.manifestSha256 !== "string" ||
      !digestPattern.test(model.manifestSha256) || typeof model.operationalEligible !== "boolean") throw unavailable();
    input = { ...change.input, manifest: manifest as Json, manifestSha256: model.manifestSha256,
      operationalEligible: model.operationalEligible };
  }
  const { data, error } = await operatorClient().rpc("prediction_admin", {
    ...actor(identity), p_action: change.action, p_input: input, p_request: change.requestId,
  });
  databaseError(error);
  return data;
}
