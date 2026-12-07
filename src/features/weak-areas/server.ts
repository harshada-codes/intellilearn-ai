import "server-only";

import { operatorClient, type Identity } from "@/features/auth/server";
import { RequestError } from "@/features/auth/validation";
import type { TargetVersion, WeakAreaList, WeakAreaResult } from "./model";
import type { readTargetChange } from "./validation";

export function unavailable() {
  return new RequestError(503, "weak_areas_unavailable", "Weak area information is temporarily unavailable.");
}

export function resourceUnavailable() {
  return new RequestError(404, "weak_area_not_found", "The requested weak area resource is unavailable.");
}

const conflicts = {
  benchmark_unavailable: "The benchmark changed or is unavailable for this offering. Refresh the selection.",
  stale_target: "The target changed or is no longer current or scheduled. Refresh and try again.",
  request_conflict: "This request ID was used for a different change.",
};

function check(error: { code: string; message: string } | null) {
  if (!error) return;
  if (error.code === "42501") throw new RequestError(403, "forbidden", "You do not have access to this operation.");
  if (error.code === "P0002") throw resourceUnavailable();
  if (error.code === "23514" && Object.hasOwn(conflicts, error.message)) {
    throw new RequestError(409, error.message, conflicts[error.message as keyof typeof conflicts]);
  }
  if (["23P01", "23505", "23503", "40001", "40P01"].includes(error.code)) {
    throw new RequestError(409, "target_conflict", "The target conflicts with existing configuration. Refresh and check the effective dates.");
  }
  if (error.code === "23514" && error.message === "invalid_effective_time") {
    throw new RequestError(400, "invalid_effective_time", "Choose a current or future effective time within the academic session.");
  }
  if (["23514", "23502", "22007", "22008", "22003", "22P02"].includes(error.code)) {
    throw new RequestError(400, "invalid_input", "Check the target percentage, offering and verification fields.");
  }
  throw unavailable();
}

export function readWeakAreas(identity: Identity): Promise<WeakAreaList>;
export function readWeakAreas(identity: Identity, registrationId: string, assignmentId?: string): Promise<WeakAreaResult>;
export async function readWeakAreas(identity: Identity, registrationId?: string, assignmentId?: string) {
  const { data, error } = await operatorClient().rpc("weak_area_results", {
    p_actor: identity.user, p_session: identity.session, p_registration: registrationId, p_assignment: assignmentId,
  });
  check(error);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw unavailable();
  return data as WeakAreaList | WeakAreaResult;
}

export async function readTargets(identity: Identity, divisionId: string, subjectId: string) {
  const { data, error } = await operatorClient().rpc("weak_area_targets", {
    p_actor: identity.user, p_session: identity.session, p_division: divisionId, p_subject: subjectId,
  });
  check(error);
  if (!Array.isArray(data)) throw unavailable();
  return data as TargetVersion[];
}

export async function changeTarget(identity: Identity, change: ReturnType<typeof readTargetChange>) {
  const { data, error } = await operatorClient().rpc("weak_area_target_change", {
    p_actor: identity.user, p_session: identity.session, p_action: change.action, p_request: change.requestId, p_input: change.input,
  });
  check(error);
  if (!data) throw unavailable();
  return { id: data, requestId: change.requestId };
}
