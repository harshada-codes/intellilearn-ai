export const targetKinds = {
  institutional_threshold: "Verified institutional target",
  learning_target: "Learning target",
} as const;

export type TargetKind = keyof typeof targetKinds;

export type EvidenceReason = "no_target" | "benchmark_unavailable" | "benchmark_outside_enrollment" |
  "benchmark_pending" | "no_released_mark" | "absent" | "marks_unavailable" | "invalid_score";

export const evidenceReasons: Record<EvidenceReason, string> = {
  no_target: "No applicable target is configured for this subject.",
  benchmark_unavailable: "The configured benchmark is unavailable. A verified replacement is needed.",
  benchmark_outside_enrollment: "The benchmark falls outside this enrollment.",
  benchmark_pending: "The benchmark assessment has not taken place yet.",
  no_released_mark: "No released mark is available for this benchmark.",
  absent: "The released record shows absence.",
  marks_unavailable: "The released record has no mark.",
  invalid_score: "The released mark is outside the verified assessment scale.",
};

export type WeakAreaResult = {
  registrationId: string;
  enrollmentId: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  divisionId: string;
  sessionId: string;
  assignmentId: string | null;
  status: "weak" | "target_met" | "insufficient_evidence" | "target_unavailable";
  reason: EvidenceReason | null;
  rank: number | null;
  observedPercent: string | null;
  targetPercent: string | null;
  gapPercentagePoints: string | null;
  target: { id: string; kind: TargetKind; version: number; effectiveFrom: string } | null;
  benchmark: {
    id: string; revision: number; title: string; type: string; assessedOn: string; maximumMarks: string;
  } | null;
  evidence: {
    id: string; revision: number; earnedMarks: string | null; observation: "scored" | "absent" | "unavailable"; releasedAt: string;
  } | null;
  methodVersion: "fr06-single-assessment-v1";
  evaluatedAt: string;
};

export type WeakAreaList = {
  status: "ready" | "no_current_enrollment" | "no_registrations";
  enrollmentId: string | null;
  items: WeakAreaResult[];
};

export type TargetVersion = {
  id: string;
  version: number;
  revision: number;
  targetPercent: string;
  targetKind: TargetKind;
  sourceReference: string;
  assessmentId: string;
  assessmentRevision: number;
  assessmentTitle: string;
  benchmarkAvailable: boolean;
  effectiveFrom: string;
  effectiveUntil: string;
  createdAt: string;
  updatedAt: string;
  state: "current" | "scheduled" | "ended" | "cancelled";
};

const institutionalTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
});

export function targetTime(instant: string) {
  return institutionalTime.format(new Date(instant)) + " IST";
}
