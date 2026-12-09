import type { Plan, Task } from "../personalized-learning/model";
import type { WeakAreaResult } from "../weak-areas/model";

export const journeyPath = "/account/student/journey";

export type Milestone = {
  key: string;
  date: string | null;
  kind: "academic" | "learning" | "completed" | "finding" | "competency" | "reported" | "preference" | "project" | "bookmark";
  title: string;
  detail: string;
  href: string;
  action: string;
};

const institutionalDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});

export function journeyDay(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  const parts = institutionalDay.formatToParts(time);
  return ["year", "month", "day"].map((field) => parts.find(({ type }) => type === field)?.value).join("-");
}

export function timeline(items: Milestone[]) {
  return [...items].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.key.localeCompare(b.key));
}

export function completedActivities(plans: Plan[]) {
  return plans.flatMap(({ tasks }) => tasks.filter((task): task is Task & { completedAt: string } =>
    task.status === "completed" && !!task.completedAt && journeyDay(task.completedAt) !== null))
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt) || a.id.localeCompare(b.id));
}

export function earlierPractice(finding: WeakAreaResult, activities: ReturnType<typeof completedActivities>) {
  if (!finding.benchmark) return undefined;
  const assessedOn = finding.benchmark.assessedOn;
  return activities.find((task) => task.subjectCode === finding.subjectCode && task.subjectName === finding.subjectName
    && (journeyDay(task.completedAt) ?? assessedOn) < assessedOn);
}
