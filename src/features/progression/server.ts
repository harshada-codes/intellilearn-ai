import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { AcademicList } from "@/features/academics/model";
import { readAcademics } from "@/features/academics/server";
import { missing } from "@/features/academics/validation";
import type { Identity } from "@/features/auth/server";
import { invalid, readUuid, RequestError } from "@/features/auth/validation";
import { academicToday, semesterRoadmap, type Progression, type Subject } from "./model";

function unavailable() {
  return new RequestError(503, "progression_unavailable", "Semester progression is temporarily unavailable.");
}

async function registeredSubjects(identity: Identity, enrollmentId: string) {
  const subjects: Subject[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const page = await readAcademics(identity, { resource: "registrations", scope: enrollmentId, offset, q: "" }) as AcademicList;
    for (const { code, name } of page.items) {
      if (typeof code !== "string" || typeof name !== "string") throw unavailable();
      subjects.push({ code, name });
    }
    offset = page.nextOffset;
  }
  return subjects;
}

export async function readProgression(
  client: SupabaseClient<Database>, identity: Identity, role: "student" | "administrator", params: URLSearchParams,
): Promise<Progression> {
  if (params.size !== 1 || !params.has("scope")) invalid("Supply one enrollment scope.");
  const id = readUuid(params.get("scope"));
  const { data: enrollment, error } = await client.from("student_enrollments")
    .select("starts_on,ends_before").eq("id", id).is("voided_at", null).maybeSingle();
  if (error) throw unavailable();
  if (!enrollment) throw missing();

  const today = academicToday();
  const { starts_on: startsOn, ends_before: endsBefore } = enrollment;
  const placement = today < startsOn ? "scheduled" : today >= endsBefore ? "ended" : "current";
  const [official, subjects] = await Promise.all([
    client.from("enrollment_results").select("result_code,published_on").eq("enrollment_id", id)
      .is("voided_at", null).not("released_at", "is", null).maybeSingle(),
    role === "student" && placement !== "ended" ? registeredSubjects(identity, id) : null,
  ]);
  if (official.error) throw unavailable();
  return {
    placement,
    eligibility: "undetermined",
    result: official.data ? { code: official.data.result_code, publishedOn: official.data.published_on } : null,
    roadmap: subjects?.length ? semesterRoadmap(startsOn, endsBefore, subjects, today) : null,
  };
}
