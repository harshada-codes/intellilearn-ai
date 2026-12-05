export type AcademicRole = "student" | "teacher" | "administrator";

export const resources = {
  student: ["profile", "enrollments", "registrations", "marks", "attendance", "attendance-totals", "results"],
  teacher: ["allocations", "roster", "assessments", "marks", "attendance"],
  administrator: ["student-options", "students", "enrollments", "divisions", "subjects", "registrations", "assessments", "marks", "attendance", "results"],
} as const;

export const actions = {
  student: ["display_name", "profile_edit"],
  teacher: ["mark_enter", "mark_correct", "attendance_enter", "attendance_correct"],
  administrator: [
    "student_create", "student_correct", "enrollment_create", "enrollment_correct", "enrollment_close", "enrollment_void",
    "registration_create", "registration_void", "assessment_create", "assessment_correct", "assessment_void",
    "mark_correct", "mark_release", "mark_void", "attendance_correct", "attendance_release", "attendance_void",
    "result_create", "result_correct", "result_release", "result_void",
  ],
} as const;

export type AcademicAction = (typeof actions)[AcademicRole][number];
export type AcademicResource = (typeof resources)[AcademicRole][number];
export type AcademicRow = Record<string, string | number | boolean | string[] | null>;
export type AcademicList = { items: AcademicRow[]; nextOffset: number | null };

export function isAcademicRole(value: string): value is AcademicRole {
  return Object.hasOwn(resources, value);
}

export function academicPath(role: AcademicRole, operation: string) {
  return "/api/academics/" + role + "/" + operation;
}
