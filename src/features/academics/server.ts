import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { contextFor, destination, operatorClient, pageIdentityContext, requireIdentity, type Identity } from "@/features/auth/server";
import { RequestError } from "@/features/auth/validation";
import type { Database } from "@/lib/supabase/database.types";
import type { AcademicList, AcademicRole, AcademicRow } from "./model";
import { missing, type readAcademicMutation, type readAcademicQuery } from "./validation";

const conflicts: Record<string, string> = {
  stale_record: "This record changed or already has that status. Refresh and try again.",
  referenced_record: "This record is in use and its historical details are locked.",
  historical_record: "This operation is unavailable for the historical record.",
  request_conflict: "This request ID was already used for a different change.",
};

function unavailable() {
  return new RequestError(503, "academics_unavailable", "Academic records are temporarily unavailable.");
}

function check(error: { code: string; message: string } | null) {
  if (!error) return;
  if (error.code === "42501") throw new RequestError(403, "forbidden", "You do not have permission to access these records.");
  if (error.code === "P0002") throw missing();
  if (error.code === "23P01") throw new RequestError(409, "enrollment_overlap", "The dates overlap another confirmed placement.");
  if (Object.hasOwn(conflicts, error.message)) throw new RequestError(409, error.message, conflicts[error.message]);
  if (error.code === "23505") throw new RequestError(409, "duplicate_record", "A record with these details already exists.");
  if (error.code === "23503") throw new RequestError(409, "reference_unavailable", "A selected record is unavailable or has changed.");
  if (error.code === "40P01" || error.code === "40001") {
    throw new RequestError(409, "concurrent_change", "Another change is in progress. Refresh and try again.");
  }
  const detail: Record<string, string> = {
    invalid_marks: "Enter marks within the maximum for the selected assessment.",
    academic_scope: "The selected subject, enrollment or assessment does not match the institutional scope.",
    academic_dates: "The selected dates must fall within the verified enrollment and academic session.",
  };
  if (["23514", "23502", "22007", "22008", "22023", "22P02", "22003"].includes(error.code)) {
    throw new RequestError(400, "invalid_input", detail[error.message] ?? "Check the academic record values and grading scale.");
  }
  throw unavailable();
}

export async function academicIdentity(client: SupabaseClient<Database>, role: AcademicRole) {
  const identity = await requireIdentity(client);
  const context = await contextFor(identity);
  if (!context) throw new RequestError(401, "unauthenticated", "Sign in to continue.");
  if (context.role !== role) throw new RequestError(403, "forbidden", "You do not have permission to access these records.");
  return identity;
}

export async function requireAcademicPage(role: AcademicRole) {
  const { identity, context } = await pageIdentityContext();
  if (!identity || !context?.role) redirect(destination(context));
  if (context.role !== role) redirect("/account/unauthorized");
  return identity;
}

export async function readAcademics(identity: Identity, query: ReturnType<typeof readAcademicQuery>): Promise<AcademicList | AcademicRow> {
  const result = await operatorClient().rpc("academics_read", {
    p_actor: identity.user, p_session: identity.session, p_resource: query.resource, p_scope: query.scope,
    p_offset: query.offset, p_query: query.q,
  });
  check(result.error);
  if (result.data == null) throw unavailable();
  if (query.resource === "profile") return result.data as AcademicRow;
  if (!Array.isArray(result.data)) throw unavailable();
  return {
    items: result.data.slice(0, 25) as AcademicRow[],
    nextOffset: result.data.length > 25 && query.offset < 100000 ? query.offset + 25 : null,
  };
}

export async function changeAcademics(
  client: SupabaseClient<Database>, identity: Identity, change: ReturnType<typeof readAcademicMutation>,
) {
  if (change.action === "display_name") {
    const result = await client.from("profiles").update({ full_name: change.input.fullName as string })
      .eq("id", identity.user).select("full_name").maybeSingle();
    check(result.error);
    if (!result.data) throw missing();
    return result.data;
  }
  const result = await operatorClient().rpc("academics_change", {
    p_actor: identity.user, p_session: identity.session, p_action: change.action,
    p_target: change.target, p_request: change.requestId, p_input: change.input,
  });
  check(result.error);
  if (!result.data) throw unavailable();
  return { id: result.data, requestId: change.action === "profile_edit" ? null : change.requestId };
}
