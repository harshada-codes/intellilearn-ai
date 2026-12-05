import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";
import { contextFor, destination, operatorClient, pageIdentityContext, requireIdentity, type Identity } from "@/features/auth/server";
import { RequestError } from "@/features/auth/validation";
import type { Database } from "@/lib/supabase/database.types";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AdminAllocation, AdminItem, AdminList, Allocation, Branch, Division, List, ListQuery, Session, SessionRecord, Semester, Subject } from "./model";
import { missing, type parseMutation } from "./validation";

type Client = SupabaseClient<Database>;
type Role = "administrator" | "teacher";

const pageSize = 25;
const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

const conflicts: Record<string, string> = {
  stale_record: "This record changed. Refresh the list and try again.",
  ended_session: "The academic session has ended.",
  referenced_record: "This record is in use. Its historical details are locked.",
  session_ineligible: "Choose a current or upcoming academic session.",
  session_not_started: "Activate the allocation after its academic session starts.",
  subject_archived: "This subject has been archived.",
  subject_has_active_allocations: "Deactivate current or upcoming allocations before archiving this subject.",
  teacher_ineligible: "Choose an active Teacher with a verified email address.",
  allocation_mismatch: "Choose a subject and division in the same branch and semester.",
  assignment_state: "This allocation already has that status. Refresh the list.",
  request_conflict: "This request ID was used for another change.",
};

function unavailable() {
  return new RequestError(503, "institution_unavailable", "Institutional records are temporarily unavailable. Try again shortly.");
}

function databaseError(error: { code: string; message: string } | null) {
  if (!error) return;
  if (error.code === "42501") throw new RequestError(403, "forbidden", "You do not have permission to access these records.");
  if (error.code === "P0002") throw missing();
  if (error.code === "23P01") throw new RequestError(409, "session_overlap", "These dates overlap another academic session.");
  if (Object.hasOwn(conflicts, error.message)) throw new RequestError(409, error.message, conflicts[error.message]);
  if (error.code === "23505") throw new RequestError(409, "duplicate_record", "A record with these details already exists.");
  if (error.code === "23503") throw new RequestError(409, "reference_unavailable", "A selected record is unavailable or has changed.");
  if (["23514", "23502", "22007", "22008", "22023", "22P02"].includes(error.code)) {
    throw new RequestError(400, "invalid_input", "Check the institutional record details and try again.");
  }
  throw unavailable();
}

export async function institutionIdentity(client: Client, role: Role) {
  const identity = await requireIdentity(client);
  const context = await contextFor(identity);
  if (!context) throw new RequestError(401, "unauthenticated", "Sign in to continue.");
  if (context.role !== role) throw new RequestError(403, "forbidden", "You do not have permission to access these records.");
  return identity;
}

export const institutionPage = cache(async (role: Role) => {
  const { identity, context } = await pageIdentityContext();
  if (!identity || !context?.role) redirect(destination(context));
  if (context.role !== role) redirect("/account/unauthorized");
  return { identity, client: await createServerSupabaseClient() };
});

export async function changeInstitution(identity: Identity, change: ReturnType<typeof parseMutation>) {
  const result = await operatorClient().rpc("institution_change", {
    p_actor: identity.user, p_session: identity.session, p_action: change.action,
    p_target: change.target ?? undefined, p_request: change.requestId, p_input: change.input,
  });
  databaseError(result.error);
  if (!result.data) throw unavailable();
  return { id: result.data, requestId: change.requestId };
}

function rows<T>({ data, error }: { data: T[] | null; error: { code: string; message: string } | null }): T[] {
  databaseError(error);
  if (!data) throw unavailable();
  return data;
}

function page<T>(data: T[], offset: number): List<T> {
  return { items: data.slice(0, pageSize), nextOffset: data.length > pageSize && offset < 100000 ? offset + pageSize : null };
}

function match(query: ListQuery) {
  const names = {
    academicYearId: "academic_year_id", branchId: "branch_id", semesterId: "semester_id",
    divisionId: "division_id", subjectId: "subject_id", teacherId: "teacher_id",
  } as const;
  return Object.fromEntries(Object.entries(names).flatMap(([key, column]) => {
    const value = query[key as keyof typeof names];
    return value ? [[column, value]] : [];
  }));
}

function search(value: string) {
  return value.replace(/[$.*+?^{}()|[\]\\]/g, "\\$&");
}

function session(row: { id: string; name: string; starts_on: string; ends_on: string }, currentDate: string): Session {
  const { id, name, starts_on: startsOn, ends_on: endsOn } = row;
  return { id, name, startsOn, endsOn, status: startsOn > currentDate ? "upcoming" : endsOn < currentDate ? "ended" : "current" };
}

function semester(row: { id: string; number: number; year_level: string }): Semester {
  return { id: row.id, number: row.number, yearLevel: row.year_level };
}

function contains(searchable: string, query: ListQuery) {
  return searchable.toLowerCase().includes(query.q?.toLowerCase() ?? "");
}

const allocationColumns = "id,division:divisions!teacher_assignments_division_fkey(id,label,session:academic_years(id,name,starts_on,ends_on),branch:branches(id,code,name),semester:semesters(id,number,year_level)),subject:subjects!teacher_assignments_subject_fkey!inner(id,code,name)";

function allocation(row: {
  id: string;
  division: (Allocation["division"] & {
    session: Parameters<typeof session>[0] | null;
    branch: Branch | null;
    semester: Parameters<typeof semester>[0] | null;
  }) | null;
  subject: Allocation["subject"] | null;
}, currentDate: string): Allocation {
  const division = row.division;
  if (!division?.session || !division.branch || !division.semester || !row.subject) throw unavailable();
  return {
    id: row.id, session: session(division.session, currentDate), branch: division.branch, semester: semester(division.semester),
    division: { id: division.id, label: division.label },
    subject: { id: row.subject.id, code: row.subject.code, name: row.subject.name },
  };
}

export async function teacherAllocations(client: Client, identity: Identity, offset: number): Promise<List<Allocation>> {
  const result = await client.from("teacher_assignments").select(allocationColumns)
    .eq("teacher_id", identity.user).eq("active", true).order("id").range(offset, offset + pageSize);
  return page(rows(result).map((row) => allocation(row, calendar.format(new Date()))), offset);
}

export async function institutionalList(client: Client, identity: Identity, list: AdminList, query: ListQuery): Promise<List<AdminItem>> {
  const { offset, q, status } = query;
  const currentDate = calendar.format(new Date());
  if (list === "teacher-options") {
    const candidates = rows(await operatorClient().rpc("institution_teacher_options", {
      p_actor: identity.user, p_session: identity.session, p_search: q ?? "", p_offset: offset,
    }));
    return page(candidates.map(({ id, full_name }) => ({ id, fullName: full_name })), offset);
  }
  if (list === "branches") {
    const data = rows(await client.from("branches").select("id,code,name").order("code"));
    return page(data.filter((row) => contains(row.code + " " + row.name, query)), 0);
  }
  if (list === "semesters") {
    const data = rows(await client.from("semesters").select("id,number,year_level").order("number"));
    return page(data.filter((row) => contains(row.number + " " + row.year_level, query)).map(semester), 0);
  }
  if (list === "sessions") {
    let request = client.from("academic_years").select("id,name,starts_on,ends_on,source_reference,updated_at,usage:divisions(count)");
    if (q) request = request.filter("name", "imatch", search(q));
    if (status === "ended") request = request.lt("ends_on", currentDate);
    if (status === "upcoming") request = request.gt("starts_on", currentDate);
    if (status === "current") request = request.lte("starts_on", currentDate).gte("ends_on", currentDate);
    const data = rows(await request.order("starts_on", { ascending: false }).order("id").range(offset, offset + pageSize));
    return page(data.map((row): SessionRecord => {
      const record = session(row, currentDate);
      return {
        ...record, updatedAt: row.updated_at, sourceReference: row.source_reference,
        canCorrect: record.status !== "ended" && (row.usage[0]?.count ?? 0) === 0,
      };
    }), offset);
  }
  if (list === "divisions") {
    let request = client.from("divisions").select(
      "id,label,source_reference,updated_at,session:academic_years(id,name,starts_on,ends_on),branch:branches(id,code,name),semester:semesters(id,number,year_level),usage:teacher_assignments(count),enrollments:student_enrollments(id),assessments(id)",
    ).match(match(query));
    if (q) request = request.filter("label", "imatch", search(q));
    const data = rows(await request.limit(1, { referencedTable: "enrollments" })
      .limit(1, { referencedTable: "assessments" }).order("label").order("id").range(offset, offset + pageSize));
    return page(data.map((row): Division => {
      if (!row.session || !row.branch || !row.semester) throw unavailable();
      const context = session(row.session, currentDate);
      return {
        id: row.id, label: row.label, session: context, branch: row.branch, semester: semester(row.semester),
        updatedAt: row.updated_at, sourceReference: row.source_reference, canCorrect: context.status !== "ended" && !row.usage[0]?.count && !row.enrollments.length && !row.assessments.length,
      };
    }), offset);
  }
  if (list === "subjects") {
    let request = client.from("subjects").select(
      "id,code,name,archived_at,source_reference,updated_at,branch:branches(id,code,name),semester:semesters(id,number,year_level),usage:teacher_assignments(count),registrations:enrollment_subjects(id),assessments(id)",
    ).match(match(query));
    if (q) request = request.filter("code", "imatch", search(q));
    if (status === "available") request = request.is("archived_at", null);
    if (status === "archived") request = request.not("archived_at", "is", null);
    const data = rows(await request.limit(1, { referencedTable: "registrations" })
      .limit(1, { referencedTable: "assessments" }).order("code").order("id").range(offset, offset + pageSize));
    return page(data.map((row): Subject => {
      if (!row.branch || !row.semester) throw unavailable();
      return {
        id: row.id, code: row.code, name: row.name, branch: row.branch, semester: semester(row.semester),
        updatedAt: row.updated_at, sourceReference: row.source_reference, archivedAt: row.archived_at,
        canCorrect: !row.archived_at && !row.usage[0]?.count && !row.registrations.length && !row.assessments.length,
      };
    }), offset);
  }
  let request = client.from("teacher_assignments").select(
    "id,active,updated_at,source_reference,division:divisions!teacher_assignments_division_fkey(id,label,session:academic_years(id,name,starts_on,ends_on),branch:branches(id,code,name),semester:semesters(id,number,year_level)),subject:subjects!teacher_assignments_subject_fkey!inner(id,code,name,archived_at),teacher:user_roles!teacher_assignments_teacher_role_fkey(profile:profiles!user_roles_user_id_fkey(id,full_name,account_status))",
  ).match(match(query));
  if (q) request = request.filter("subject.code", "imatch", search(q));
  if (status) request = request.eq("active", status === "active");
  const data = rows(await request.order("created_at", { ascending: false }).order("id").range(offset, offset + pageSize));
  return page(data.map((row): AdminAllocation => {
    const profile = row.teacher?.profile;
    if (!profile) throw unavailable();
    const record = allocation(row, currentDate);
    return {
      ...record, teacher: { id: profile.id, fullName: profile.full_name },
      updatedAt: row.updated_at, sourceReference: row.source_reference, active: row.active,
      canActivate: !row.subject?.archived_at && profile.account_status === "active" && record.session.status === "current",
    };
  }), offset);
}
