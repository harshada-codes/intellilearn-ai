import type { AcademicRow } from "@/features/academics/model";
import { academicPercentage } from "@/features/academics/presentation";

export const teacherViews = {
  roster: "Student roster",
  analytics: "Academic analytics",
  "weak-areas": "Weak area insights",
};

export type TeacherView = keyof typeof teacherViews;

export function teacherViewHref(view: TeacherView, parameters: Record<string, string> = {}) {
  const query = new URLSearchParams(Object.entries(parameters).filter(([, value]) => value));
  return "/account/teacher/" + view + (query.size ? "?" + query : "");
}

export function rosterMatches(row: AcademicRow, search: string) {
  return [row.full_name, row.roll_number].some((value) => String(value ?? "").toLowerCase().includes(search.toLowerCase()));
}

export function releasedAttendance(rows: AcademicRow[], from: string, through: string) {
  return rows.filter(({ attended_on }) => String(attended_on) >= from && String(attended_on) <= through);
}

export function attendanceTotals(rows: AcademicRow[]) {
  let attended = 0;
  let expected = 0;
  for (const row of rows) {
    attended += Number(row.attended_sessions);
    expected += Number(row.total_sessions);
  }
  return { attended, expected, days: rows.length, percent: academicPercentage(attended, expected) };
}

function decimalUnits(value: AcademicRow[string]) {
  const text = String(value);
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return { units: BigInt(whole + fraction), scale: BigInt(10) ** BigInt(fraction.length) };
}

export function sittingSummary(rows: AcademicRow[], maximum: AcademicRow[string]) {
  const bins = [
    { label: "0 to <25%", count: 0 },
    { label: "25 to <50%", count: 0 },
    { label: "50 to <75%", count: 0 },
    { label: "75 to 100%", count: 0 },
  ];
  let sum = 0;
  let scored = 0;
  let absent = 0;
  let unavailable = 0;
  const limit = decimalUnits(maximum);
  for (const row of rows) {
    if (row.observation === "absent") absent++;
    if (row.observation === "unavailable") unavailable++;
    if (row.observation !== "scored" || !limit || limit.units === BigInt(0)) continue;
    const earned = decimalUnits(row.obtained_marks);
    if (!earned) continue;
    const numerator = earned.units * limit.scale;
    const denominator = limit.units * earned.scale;
    const percent = academicPercentage(row.obtained_marks, maximum);
    if (numerator > denominator || percent === null || !Number.isFinite(percent)) continue;
    // Exact decimal boundaries keep a mathematically exact 25% in the second interval.
    bins[Math.min(3, Number(BigInt(4) * numerator / denominator))].count++;
    sum += percent;
    scored++;
  }
  return { bins, scored, absent, unavailable, mean: scored ? sum / scored : null };
}
