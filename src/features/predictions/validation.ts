import { invalid, readUuid } from "@/features/auth/validation";

const codePattern = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("Check the submitted form.");
  return value as Record<string, unknown>;
}

function keys(body: Record<string, unknown>, expected: string[]) {
  if (Object.keys(body).length !== expected.length || expected.some((key) => !Object.hasOwn(body, key))) {
    invalid("Check the submitted form fields.");
  }
}

function code(value: unknown) {
  if (typeof value !== "string" || !codePattern.test(value)) invalid("Enter a valid version or assessment code.");
  return value;
}

function reference(value: unknown, message = "Enter a short approval, calendar, or change reference.") {
  if (typeof value !== "string" || !value.trim() || value.length > 200 || /[\p{Cc}]/u.test(value)) {
    invalid(message);
  }
  return value.trim();
}

function windowTime(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) invalid("Choose a date and time in IST.");
  const instant = new Date(value + ":00+05:30");
  const local = new Date(instant.getTime() + 330 * 60_000);
  if (!Number.isFinite(local.getTime()) || local.toISOString().slice(0, 16) !== value) invalid("Choose a valid date and time.");
  return instant.toISOString();
}

export function readForecastRequest(body: Record<string, unknown>) {
  keys(body, ["registrationId", "requestId"]);
  return { registration: readUuid(body.registrationId), requestId: readUuid(body.requestId) };
}

function assessmentMap(value: unknown) {
  const entries = Object.entries(object(value));
  if (entries.length < 1 || entries.length > 64) invalid("Enter between one and 64 verified assessment keys.");
  const seen = new Set<string>();
  return Object.fromEntries(entries.map(([sourceKey, mapping]) => {
    if (!sourceKey || sourceKey.length > 200 || sourceKey.trim() !== sourceKey || /[\p{Cc}]/u.test(sourceKey)) {
      invalid("Check the verified assessment keys.");
    }
    const entry = object(mapping);
    keys(entry, ["slot", "kind", "sourceType"]);
    const slot = code(entry.slot);
    if (seen.has(slot)) invalid("Each assessment must map to a distinct slot.");
    seen.add(slot);
    return [sourceKey, { slot, kind: code(entry.kind), sourceType: reference(entry.sourceType, "Enter the verified FR-02 assessment type.") }];
  }));
}

export function readModelChange(body: Record<string, unknown>) {
  const action = body.action;
  const common = ["action", "requestId", "reference"];
  const requestId = readUuid(body.requestId);
  const details = { reference: reference(body.reference) };
  if (action === "stage" || action === "activate" || action === "retire") {
    keys(body, [...common, "modelVersion"]);
    return { action, requestId, input: { ...details, modelVersion: code(body.modelVersion) } };
  }
  if (action === "window_retire") {
    keys(body, [...common, "windowId"]);
    return { action, requestId, input: { ...details, windowId: readUuid(body.windowId) } };
  }
  if (action !== "window") invalid("Choose a supported model operation.");
  keys(body, [...common, "divisionId", "subjectId", "regime", "cutoff", "closesAt", "assessmentMap", "policy"]);
  const policy = object(body.policy);
  keys(policy, ["minimumScored", "useAttendance", "priorSgpaScale"]);
  const { minimumScored, useAttendance, priorSgpaScale } = policy;
  const map = assessmentMap(body.assessmentMap);
  if (typeof minimumScored !== "number" || !Number.isInteger(minimumScored) || minimumScored < 1 ||
    minimumScored > Object.keys(map).length || typeof useAttendance !== "boolean" ||
    (priorSgpaScale !== null && (typeof priorSgpaScale !== "number" || !Number.isFinite(priorSgpaScale) ||
      priorSgpaScale < 0.000001 || priorSgpaScale > 10_000))) invalid("Check the required marks, attendance choice, and prior SGPA scale.");
  const cutoff = windowTime(body.cutoff);
  const closesAt = windowTime(body.closesAt);
  if (closesAt <= cutoff) invalid("The closing time must follow the observation cutoff.");
  return {
    action, requestId,
    input: { ...details, divisionId: readUuid(body.divisionId), subjectId: readUuid(body.subjectId),
      regime: code(body.regime), cutoff, closesAt, assessmentMap: map, policy: { minimumScored, useAttendance, priorSgpaScale } },
  };
}
