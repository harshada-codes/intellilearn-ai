export const sections = [
  { id: "branches", title: "Branches", search: "Branch name or code" },
  { id: "sessions", title: "Academic sessions", search: "Session name" },
  { id: "semesters", title: "Semesters", search: "Semester number or year level" },
  { id: "divisions", title: "Divisions", search: "Division label" },
  { id: "subjects", title: "Subjects", search: "Subject code" },
  { id: "assignments", title: "Teacher assignments", search: "Subject code" },
] as const;

export type Section = typeof sections[number]["id"];
export type AdminList = Section | "teacher-options";
export type SessionStatus = "upcoming" | "current" | "ended";

export type Branch = { id: string; code: string; name: string };
export type Semester = { id: string; number: number; yearLevel: string };
export type Session = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  status: SessionStatus;
};
export type Teacher = { id: string; fullName: string };
type Editable = { updatedAt: string; sourceReference: string | null };
export type SessionRecord = Session & Editable & { canCorrect: boolean };
export type Division = Editable & {
  id: string;
  label: string;
  session: Session;
  branch: Branch;
  semester: Semester;
  canCorrect: boolean;
};
export type Subject = Editable & {
  id: string;
  code: string;
  name: string;
  branch: Branch;
  semester: Semester;
  archivedAt: string | null;
  canCorrect: boolean;
};
export type Allocation = {
  id: string;
  session: Session;
  branch: Branch;
  semester: Semester;
  division: { id: string; label: string };
  subject: { id: string; code: string; name: string };
};
export type AdminAllocation = Allocation & Editable & {
  active: boolean;
  teacher: Teacher;
  canActivate: boolean;
};
export type AdminItem = Branch | Semester | SessionRecord | Division | Subject | AdminAllocation | Teacher;
export type List<T> = { items: T[]; nextOffset: number | null };

export type ListQuery = Partial<Record<
  "q" | "academicYearId" | "branchId" | "semesterId" | "divisionId" | "subjectId" | "teacherId" | "status",
  string
>> & { offset: number };
