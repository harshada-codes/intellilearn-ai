import "server-only";

import { cache } from "react";
import { readAcademics } from "@/features/academics/server";
import type { AcademicList, AcademicResource, AcademicRole, AcademicRow } from "@/features/academics/model";
import { readAcademicQuery } from "@/features/academics/validation";
import { listAccounts, type Identity } from "@/features/auth/server";
import { isPendingApproval } from "@/features/auth/account-review";
import { institutionalList } from "@/features/institution/server";
import type { Session } from "@/features/institution/model";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type Read<T> = { ok: true; data: T } | { ok: false };

export async function readSection<T>(query: Promise<T>): Promise<Read<T>> {
  try { return { ok: true, data: await query }; } catch { return { ok: false }; }
}

export const academicRows = cache(async (identity: Identity, role: AcademicRole, resource: AcademicResource, scope?: string, offset?: number) => {
  const params = new URLSearchParams(scope ? { scope } : undefined);
  if (offset !== undefined) params.set("offset", String(offset));
  return await readAcademics(identity, readAcademicQuery(role, resource, params)) as AcademicList;
});

export async function academicProfile(identity: Identity) {
  return await readAcademics(identity, readAcademicQuery("student", "profile", new URLSearchParams())) as AcademicRow;
}

type DraftTable = "academic_records" | "attendance_records" | "enrollment_results";

export async function administratorSummary(identity: Identity) {
  const client = await createServerSupabaseClient();
  async function exactCount(query: PromiseLike<{ count: number | null; error: unknown }>) {
    const { count, error } = await query;
    if (error || count === null) throw new Error("An operational count is unavailable.");
    return count;
  }
  function drafts(table: DraftTable) {
    return exactCount(client.from(table).select("id", { count: "exact", head: true })
      .is("released_at", null).is("voided_at", null));
  }
  function activeAccounts(role: "student" | "teacher") {
    return exactCount(client.from("user_roles").select("user_id,profiles!user_roles_user_id_fkey!inner(id)", { count: "exact", head: true })
      .eq("role_code", role).eq("profiles.account_status", "active"));
  }
  const [total, students, teachers, pending, session, marks, attendance, results] = await Promise.all([
    readSection(exactCount(client.from("profiles").select("id", { count: "exact", head: true }))),
    readSection(activeAccounts("student")),
    readSection(activeAccounts("teacher")),
    readSection(exactCount(client.from("profiles").select("id", { count: "exact", head: true }).eq("account_status", "pending"))),
    readSection(institutionalList(client, identity, "sessions", { offset: 0, status: "current" })
      .then(({ items }) => items[0] as Session | undefined)),
    readSection(drafts("academic_records")),
    readSection(drafts("attendance_records")),
    readSection(drafts("enrollment_results")),
  ]);
  // The existing account review RPC returns up to 25 profiles, with pending profiles first.
  const approvals = pending.ok && pending.data < 25 ? await readSection((async () => {
    if (pending.data === 0) return 0;
    const accounts = (await listAccounts(identity, 0)).filter((account) => account.account_status === "pending");
    return accounts.length === pending.data ? accounts.filter(isPendingApproval).length : null;
  })()) : { ok: true, data: null } as const;
  return { total, students, teachers, pending, approvals, session, marks, attendance, results };
}
