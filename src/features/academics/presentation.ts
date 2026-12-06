import type { AcademicRow } from "./model";

export function academicPercentage(numerator: unknown, denominator: unknown) {
  const total = Number(denominator);
  return total > 0 ? 100 * Number(numerator) / total : null;
}

export function formatAcademicPercentage(percentage: number) {
  return new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(percentage) + "%";
}

export function markDescription(row: AcademicRow) {
  if (row.observation === "scored") {
    const percentage = academicPercentage(row.obtained_marks, row.maximum_marks);
    return row.obtained_marks + " / " + row.maximum_marks + (percentage === null ? "" : " · " + formatAcademicPercentage(percentage));
  }
  if (row.observation === "absent") return "Absent";
  if (row.observation === "unavailable") return "Marks unavailable";
  return "No released observation";
}

export function attendanceDescription(row: AcademicRow) {
  const percentage = academicPercentage(row.attended_sessions, row.total_sessions);
  const counts = row.attended_sessions + " / " + row.total_sessions;
  return percentage === null ? counts + " · No sessions expected" : counts + " sessions · " + formatAcademicPercentage(percentage);
}
