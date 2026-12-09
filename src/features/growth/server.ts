import "server-only";

import type { AcademicRow } from "@/features/academics/model";
import type { Identity } from "@/features/auth/server";
import { academicRows, readSection } from "@/features/dashboard/data";
import type { Plan, Plans } from "@/features/personalized-learning/model";
import { learningOperation } from "@/features/personalized-learning/server";

export async function semesterResult(identity: Identity, enrollment: AcademicRow) {
  const results = await readSection(academicRows(identity, "student", "results", String(enrollment.id)));
  return { results, result: results.ok ? results.data.items[0] : undefined };
}

export function studyPlans(identity: Identity, cursor?: string) {
  return readSection(learningOperation<Plans>(identity, "student", "list", cursor ? { cursor } : {}));
}

export function studyPlan(identity: Identity, planId: string) {
  return readSection(learningOperation<Plan>(identity, "student", "detail", { planId }));
}
