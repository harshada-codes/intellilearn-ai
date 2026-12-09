import type { AcademicRow } from "../academics/model";

export function placementLabel(enrollment: AcademicRow) {
  return `${enrollment.branch} · Semester ${enrollment.semester} · Division ${enrollment.label}`;
}

export const gradeFields = ["sgpa", "cgpa"] as const;
type GradeField = (typeof gradeFields)[number];

function decimal(value: AcademicRow[string] | undefined) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  return typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : null;
}

export function gradeValue(row: AcademicRow | undefined, field: GradeField) {
  const value = decimal(row?.[field]);
  const scale = decimal(row?.[field + "_scale_max"]);
  if (value === null || scale === null || !Number.isFinite(scale) || scale <= 0 || value < 0 || value > scale) return null;
  return { value, scale, label: row?.[field] + " / " + row?.[field + "_scale_max"] };
}

export function gradeComparison(
  earlier: { enrollment: AcademicRow; result?: AcademicRow } | undefined,
  later: { enrollment: AcademicRow; result?: AcademicRow } | undefined,
  field: GradeField,
) {
  if (!earlier || !later) return null;
  const before = earlier.enrollment;
  const after = later.enrollment;
  if (typeof before.branch !== "string" || before.branch !== after.branch ||
      typeof before.semester !== "number" || typeof after.semester !== "number" ||
      after.semester !== before.semester + 1) return null;

  const first = gradeValue(earlier.result, field);
  const second = gradeValue(later.result, field);
  if (!first || !second || first.scale !== second.scale) return null;
  return { first, second, change: second.value - first.value };
}

export function attendanceCounts(rows: readonly AcademicRow[]) {
  let attended = 0;
  let expected = 0;
  for (const row of rows) {
    const { attended_sessions: present, total_sessions: total } = row;
    if (typeof present !== "number" || typeof total !== "number" || !Number.isSafeInteger(present) ||
        !Number.isSafeInteger(total) || present < 0 || total < present) return null;
    attended += present;
    expected += total;
  }
  if (!Number.isSafeInteger(expected)) return null;
  return { attended, expected };
}
