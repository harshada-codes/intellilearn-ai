import "server-only";

import { operatorClient, type Identity } from "@/features/auth/server";
import { RequestError } from "@/features/auth/validation";

async function eligibility(identity: Identity, action: "self" | "list" | "grant" | "revoke", targets: string[] = []) {
  const { data, error } = await operatorClient().rpc("ai_tutor_eligibility", {
    p_actor: identity.user, p_session: identity.session, p_action: action,
    p_targets: targets, p_confirmed: action === "grant" || action === "revoke",
  });
  if (error?.code === "42501") throw new RequestError(403, "forbidden", "You do not have access to this Tutor operation.");
  if (error?.code === "23514") {
    throw new RequestError(409, "ineligible_student_account", "Tutor access requires an active Student account with a confirmed email.");
  }
  if (error) throw new RequestError(503, "tutor_eligibility_unavailable", "Tutor eligibility is temporarily unavailable.");
  return data;
}

export async function tutorPilotAllows(identity: Identity) {
  return await eligibility(identity, "self") === true;
}

export async function listTutorEligibility(identity: Identity, studentIds: string[]) {
  const data = studentIds.length ? await eligibility(identity, "list", studentIds) : [];
  if (!Array.isArray(data) || !data.every((id) => typeof id === "string")) {
    throw new RequestError(503, "tutor_eligibility_unavailable", "Tutor eligibility is temporarily unavailable.");
  }
  return new Set(data);
}

export async function changeTutorEligibility(identity: Identity, studentId: string, grant: boolean) {
  await eligibility(identity, grant ? "grant" : "revoke", [studentId]);
}
