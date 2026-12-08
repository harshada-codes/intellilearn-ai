const day = 86_400_000;
const week = 7 * day;
const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

export type Subject = { code: string; name: string };

export type SemesterRoadmap = {
  startsOn: string;
  endsBefore: string;
  subjects: Subject[];
  currentWeek: number;
  totalWeeks: number;
};

export type Progression = {
  placement: "scheduled" | "current" | "ended";
  eligibility: "undetermined";
  result: { code: string | null; publishedOn: string } | null;
  roadmap: SemesterRoadmap | null;
};

const timestamp = (date: string) => Date.parse(date + "T00:00:00Z");
const dateString = (time: number) => new Date(time).toISOString().slice(0, 10);

export function semesterRoadmap(startsOn: string, endsBefore: string, subjects: Subject[], today: string): SemesterRoadmap {
  const start = timestamp(startsOn);
  const totalWeeks = Math.ceil((timestamp(endsBefore) - start) / week);
  const currentWeek = Math.floor((timestamp(today) - start) / week) + 1;
  return { startsOn, endsBefore, subjects, currentWeek: Math.min(totalWeeks, Math.max(1, currentWeek)), totalWeeks };
}

export function academicToday(now = new Date()) {
  return calendar.format(now);
}

export function stages(totalWeeks: number) {
  const reviewEnd = Math.ceil(totalWeeks / 3);
  const practiceEnd = Math.ceil(totalWeeks * 2 / 3);
  return ([
    { first: 1, last: reviewEnd, title: "Review course material", objective: "review" },
    { first: reviewEnd + 1, last: practiceEnd, title: "Practise registered subjects", objective: "practice" },
    { first: practiceEnd + 1, last: totalWeeks, title: "Consolidate and revisit difficult work", objective: "mixed" },
  ] as const).filter(({ first, last }) => first <= last);
}

export function weeklyPlan(roadmap: SemesterRoadmap, number: number) {
  if (!Number.isInteger(number) || number < 1 || number > roadmap.totalWeeks) return null;
  const start = timestamp(roadmap.startsOn) + (number - 1) * week;
  const end = Math.min(start + week, timestamp(roadmap.endsBefore));
  const days = (end - start) / day;
  const stage = stages(roadmap.totalWeeks).find(({ last }) => number <= last);
  if (!stage) return null;
  const objective = stage.objective;
  const subjects = roadmap.subjects;
  const tasks = subjects.map((_, index) => ({
    ...subjects[(index + number - 1) % subjects.length],
    date: dateString(start + Math.floor(index * days / subjects.length) * day),
    objective: objective === "mixed" ? (index % 2 === 0 ? "review" : "practice") : objective,
  }));
  return { first: dateString(start), last: dateString(end - day), tasks };
}
