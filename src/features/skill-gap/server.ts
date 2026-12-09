import "server-only";

import { operatorClient, type Identity } from "@/features/auth/server";
import { RequestError } from "@/features/auth/validation";
import { buildWorkspace, type WorkspaceRecords } from "./model";
import type { readSkillGapPreferences } from "./validation";

export function skillGapUnavailable() {
  return new RequestError(503, "skill_gap_unavailable", "Skill Gap Analysis is temporarily unavailable. Try again.");
}

export async function readSkillGapRecords(identity: Identity, input?: ReturnType<typeof readSkillGapPreferences>) {
  const { data, error } = await operatorClient().rpc("skill_gap_student", {
    p_actor: identity.user, p_session: identity.session, p_revision: input?.expectedRevision,
    p_skills: input?.skills, p_role_codes: input?.roleCodes,
  });
  if (error?.code === "42501") throw new RequestError(403, "forbidden", "You do not have access to this skill profile.");
  if (error?.message === "stale_preference") {
    throw new RequestError(409, "stale_preference", "Your skill profile changed. Reload it before saving again.");
  }
  if (error?.message === "role_unavailable") {
    throw new RequestError(409, "role_unavailable", "A selected role is unavailable. Reload the catalog and try again.");
  }
  if (error?.code === "22023") throw new RequestError(400, "invalid_input", "Check your skills and preferred roles.");
  if (error || !data) throw skillGapUnavailable();
  return data as WorkspaceRecords;
}

export async function skillGapWorkspace(identity: Identity, input?: ReturnType<typeof readSkillGapPreferences>) {
  return buildWorkspace(await readSkillGapRecords(identity, input));
}
