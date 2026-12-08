import "server-only";

import { readAcademics } from "@/features/academics/server";
import type { AcademicList, AcademicRow } from "@/features/academics/model";
import { readAcademicQuery } from "@/features/academics/validation";
import type { Identity } from "@/features/auth/server";
import type { Allocation } from "@/features/institution/model";
import { teacherAllocations } from "@/features/institution/server";
import { readWeakAreas } from "@/features/weak-areas/server";
import type { WeakAreaResult } from "@/features/weak-areas/model";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export class IncompleteRead extends Error {}

async function allRows<T>(read: (offset: number) => Promise<{ items: T[]; nextOffset: number | null }>,
  key: (row: T) => string, maxPages = 200) {
  const rows = new Map<string, T>();
  let offset = 0;
  for (let page = 0; page < maxPages; page++) {
    const { items, nextOffset } = await read(offset);
    for (const row of items) {
      const id = key(row);
      if (rows.has(id)) throw new IncompleteRead();
      rows.set(id, row);
    }
    if (nextOffset === null) return [...rows.values()];
    offset = nextOffset;
  }
  throw new IncompleteRead();
}

export async function offeredAllocations(identity: Identity) {
  const client = await createServerSupabaseClient();
  return allRows((offset) => teacherAllocations(client, identity, offset), (row) => row.id, 10);
}

type Resource = "roster" | "assessments" | "marks" | "attendance";

function academicPage(identity: Identity, resource: Resource, assignment: string, offset: number) {
  const query = readAcademicQuery("teacher", resource, new URLSearchParams({ scope: assignment, offset: String(offset) }));
  return readAcademics(identity, query) as Promise<AcademicList>;
}

export function teacherRows(identity: Identity, resource: Resource, assignment: string) {
  return allRows((offset) => academicPage(identity, resource, assignment, offset), (row) => String(row.id),
    resource === "roster" || resource === "assessments" ? 20 : 200);
}

export async function releasedRows(identity: Identity, resource: "marks" | "attendance", assignment: string) {
  return (await teacherRows(identity, resource, assignment)).filter((row) => row.released_at != null && row.voided_at == null);
}

export async function academicAllocation(identity: Identity, assignment: string) {
  const list = await offeredAllocations(identity);
  const found = list.find(({ id }) => id === assignment);
  if (!found) return undefined;
  const { id, subject, branch, session, semester, division } = found;
  return { id, code: subject.code, name: subject.name, branch: branch.code, session: session.name,
    semester: semester.number, label: division.label };
}

export async function assignmentWeakAreas(identity: Identity, allocation: Allocation, roster: AcademicRow[]) {
  if (roster.length > 250) throw new IncompleteRead();
  const results: WeakAreaResult[] = [];
  for (let index = 0; index < roster.length; index += 8) {
    const batch = roster.slice(index, index + 8);
    results.push(...await Promise.all(batch.map((row) => teacherWeakArea(identity, allocation, String(row.id)))));
  }
  const currentRoster = await teacherRows(identity, "roster", allocation.id);
  const currentIds = new Set(currentRoster.map(({ id }) => id));
  if (roster.length !== currentIds.size || roster.some(({ id }) => !currentIds.has(id))) throw new IncompleteRead();
  const versions = new Set(results.map(({ target, benchmark, reason }) =>
    target && benchmark ? [target.id, target.version, benchmark.id, benchmark.revision].join("/") : reason));
  if (versions.size > 1) throw new IncompleteRead();
  const counts: Record<WeakAreaResult["status"], number> = { weak: 0, target_met: 0, insufficient_evidence: 0, target_unavailable: 0 };
  for (const result of results) counts[result.status]++;
  return { counts, results };
}

export async function teacherWeakArea(identity: Identity, allocation: Allocation, registrationId: string) {
  const result = await readWeakAreas(identity, registrationId, allocation.id);
  if (result.assignmentId !== allocation.id || result.registrationId !== registrationId || result.subjectId !== allocation.subject.id ||
    result.divisionId !== allocation.division.id || result.sessionId !== allocation.session.id) throw new IncompleteRead();
  return result;
}
