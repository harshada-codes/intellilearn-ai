export const predictionStatuses = [
  "ready", "model_unavailable", "insufficient_data", "incompatible_inputs", "window_not_open", "window_closed", "snapshot_changed",
] as const;

export type PredictionStatus = typeof predictionStatuses[number];

export type Registration = { id: string; code: string; name: string };

export type Factors = {
  scoredMarks: number;
  absentMarks: number;
  unavailableMarks: number;
  missingMarks: number;
  attendedSessions: number;
  expectedSessions: number;
  attendanceObservedDays: number;
  attendanceNoSessionsDays: number;
  priorResultUsed: boolean;
};

export type HistoryEntry = {
  id: string;
  created_at: string;
  cutoff: string;
  version: string;
  estimate: number | null;
  factors: Factors | null;
};

export type StudentPrediction = {
  status: PredictionStatus;
  cutoff: string | null;
  modelAvailable: boolean;
  history: HistoryEntry[];
};

type ModelRow = {
  version: string;
  regime: string;
  state: "staged" | "active" | "retired";
  dataset_kind: "institutional" | "public_research" | "software_test";
  staged_at: string;
  code: string;
  name: string;
  evaluation: { mae: number; rmse: number; coverage: number; evaluatedStudents: number; abstained: number };
  source: string;
  algorithm: string;
};

type OfferingOption = { id: string; branch_id: string; semester_id: string; name: string };

export type ModelAdministration = {
  models: ModelRow[];
  windows: { id: string; regime: string; cutoff: string; closes_at: string; code: string; label: string; session: string }[];
  divisions: (OfferingOption & { label: string; branch: string; semester: number })[];
  subjects: (OfferingOption & { code: string })[];
};

export function forecastTime(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
  }).format(new Date(value)) + " IST";
}
