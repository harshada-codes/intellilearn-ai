import type { WeakAreaList, WeakAreaResult } from "@/features/weak-areas/model";

export const learningApi = "/api/personalized-learning";
export const learningPage = "/account/student/personalized-learning";
export const tutorPage = "/account/student/ai-tutor";

export const objectives = {
  review: { title: "Review and recall", instruction: "Review your course material or returned feedback, then write a short summary from memory." },
  practice: { title: "Practise and check", instruction: "Try a relevant exercise from your course material or a verified resource. Check your work and note what to revisit." },
} as const;
export type Objective = keyof typeof objectives;

export const resourceTypes = { reading: "Reading", video: "Video", practice: "Practice material", reference: "Reference" } as const;
export type Resource = {
  id: string;
  title: string;
  type: keyof typeof resourceTypes;
  url: string | null;
  reference: string | null;
  sourceReference: string;
  verifiedAt: string;
};

export type AdminResource = Resource & {
  applicabilityReference: string;
  retiredAt: string | null;
  replacesId: string | null;
  revision: number;
  verifiedBy: string;
};

export type Recommendation = WeakAreaResult & { objectives: Objective[]; resources: Resource[] };
export type Recommendations = Omit<WeakAreaList, "items"> & {
  eligibleDates: string[];
  inputVersion: string;
  items: Recommendation[];
};
export type PageList<T> = { items: T[]; nextCursor: string | null };
export type Availability = { date: string; minutes: number };
export type PlanSummary = { id: string; startsOn: string; endsOn: string; createdAt: string; state: "current" | "archived" | "expired" };
export type Plans = PageList<PlanSummary> & { latestPlanId: string | null; currentPlanId: string | null; currentPlan: PlanSummary | null };
export type TaskReference = { registrationId: string; objective: Objective; subjectName: string | null; subjectCode: string | null };
export type Task = TaskReference & {
  id: string;
  date: string;
  minutes: number;
  status: "planned" | "completed";
  completedAt: string | null;
  revision: number;
  provenance: {
    status: WeakAreaResult["status"];
    rank: number | null;
    benchmark: { title: string } | null;
    target: { version: number } | null;
  } | null;
};
export type Plan = PlanSummary & {
  today: string;
  progress: { totalTasks: number; completedTasks: number; completedPlannedMinutes: number };
  availability: Availability[];
  optionalRegistrationIds: string[];
  blockMinutes: number;
  methodVersion: string;
  staleReason: "evidence_unavailable" | "enrollment_changed" | "registrations_changed" |
    "target_changed" | "benchmark_changed" | "observation_changed" | "evidence_changed" | null;
  tasks: Task[];
  unscheduled: TaskReference[];
};

const dateFormat = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function studyDate(date: string) {
  return dateFormat.format(new Date(date + "T00:00:00Z"));
}
