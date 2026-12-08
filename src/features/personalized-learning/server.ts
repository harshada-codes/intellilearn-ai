import "server-only";

import { operatorClient, type Identity } from "@/features/auth/server";
import { RequestError } from "@/features/auth/validation";
import type { Json } from "@/lib/supabase/database.types";

export function learningNotFound() {
  return new RequestError(404, "learning_not_found", "The requested learning record is unavailable.");
}

export function learningUnavailable() {
  return new RequestError(503, "learning_unavailable", "Personalized Learning is temporarily unavailable. Try again.");
}

const conflicts: Record<string, string> = {
  confirmation_required: "Confirm that you want to replace your current study plan.",
  inputs_changed: "Your academic inputs or planning dates changed. Refresh the page before generating a plan.",
  plan_changed: "Your latest plan changed. Refresh before replacing it.",
  no_eligible_scope: "A current enrollment with registered subjects is required.",
  no_schedulable_tasks: "No remaining activities fit. Check your availability and optional subjects.",
  plan_stale: "Academic inputs changed. Refresh and review your plan before regenerating it.",
  task_ineligible: "This task can only be changed during an eligible current plan, from its scheduled date onward.",
  task_changed: "This task changed. Refresh the plan and check its status.",
  resource_changed: "This resource changed or was retired. Refresh the catalog.",
  request_conflict: "This request was already used for a different change.",
};

export async function learningOperation<T>(
  identity: Identity, role: "student" | "administrator", operation: string, input: Json = {}, requestId?: string,
) {
  const { data, error } = await operatorClient().rpc(role === "student" ? "learning_student" : "learning_admin", {
    p_actor: identity.user, p_session: identity.session, p_operation: operation, p_input: input, p_request: requestId,
  });
  if (error) {
    if (error.code === "42501") throw new RequestError(403, "forbidden", "You do not have access to this operation.");
    if (error.code === "P0002") throw learningNotFound();
    if (error.code === "23514" && Object.hasOwn(conflicts, error.message)) {
      throw new RequestError(409, error.message, conflicts[error.message]);
    }
    if (["23505", "23503", "40001", "40P01"].includes(error.code)) {
      throw new RequestError(409, "concurrent_change", "Another change affected this record. Refresh and try again.");
    }
    if (["23514", "23502", "22007", "22008", "22003", "22P02"].includes(error.code)) {
      throw new RequestError(400, "invalid_input", "Check the study dates, availability, or verification fields.");
    }
    throw learningUnavailable();
  }
  if (data === null) throw learningUnavailable();
  return data as T;
}
