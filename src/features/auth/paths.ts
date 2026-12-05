
export const rolePaths = {
  student: "/account/student",
  teacher: "/account/teacher",
  placement_officer: "/account/placement-officer",
  recruiter: "/account/recruiter",
  administrator: "/account/administrator",
} as const;

export type Role = keyof typeof rolePaths;

export const roleLabels: Record<Role, string> = {
  student: "Student",
  teacher: "Teacher",
  placement_officer: "Placement Officer",
  recruiter: "Recruiter",
  administrator: "Administrator",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && Object.hasOwn(rolePaths, value);
}
