import { invalid, readUuid } from "@/features/auth/validation";
import { targetKinds } from "./model";

export function allowQuery(params: URLSearchParams, allowed: readonly string[]) {
  for (const key of params.keys()) {
    if (!allowed.includes(key) || params.getAll(key).length !== 1) invalid("Check the query parameters.");
  }
}

function shortText(value: unknown, label: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 200 || /[\p{Cc}]/u.test(value)) {
    invalid("Enter a short " + label + ".");
  }
  return value.trim();
}

function revision(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 2147483647) {
    invalid("Refresh to get the current record revision.");
  }
  return value;
}

function effectiveFrom(value: unknown) {
  if (value === null) return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    invalid("Choose an effective date and time in IST.");
  }
  const instant = new Date(value + ":00+05:30");
  const local = new Date(instant.getTime() + 330 * 60_000);
  if (!Number.isFinite(local.getTime()) || local.toISOString().slice(0, 16) !== value) {
    invalid("Choose a valid effective date and time.");
  }
  return instant.toISOString();
}

export function readTargetChange(body: Record<string, unknown>) {
  const { action, targetPercent, targetKind } = body;
  if (action !== "create" && action !== "replace" && action !== "retire") invalid("Choose a target operation.");
  const fields = ["action", "requestId", "verified", "sourceReference"];
  if (action === "create") fields.push("divisionId", "subjectId");
  else fields.push("targetId", "expectedRevision", "reason");
  if (action !== "retire") fields.push("assessmentId", "assessmentRevision", "targetPercent", "targetKind", "effectiveFrom");
  if (Object.keys(body).length !== fields.length || fields.some((field) => !Object.hasOwn(body, field))) {
    invalid("Check the target form fields.");
  }
  if (body.verified !== true) invalid("Confirm verification of the academic source.");
  const requestId = readUuid(body.requestId);
  const scope = action === "create" ? { divisionId: readUuid(body.divisionId), subjectId: readUuid(body.subjectId) } :
    { targetId: readUuid(body.targetId), expectedRevision: revision(body.expectedRevision), reason: shortText(body.reason, "reason") };
  const common = { ...scope, verified: true, sourceReference: shortText(body.sourceReference, "source reference") };
  if (action === "retire") return { action, requestId, input: common };
  if (typeof targetKind !== "string" || !Object.hasOwn(targetKinds, targetKind)) invalid("Choose the kind of target.");
  if (typeof targetPercent !== "string" || !/^\d{1,3}(?:\.\d{1,2})?$/.test(targetPercent) || Number(targetPercent) > 100) {
    invalid("Enter a percentage from 0 through 100 with up to two decimal places.");
  }
  return { action, requestId, input: { ...common, assessmentId: readUuid(body.assessmentId),
    assessmentRevision: revision(body.assessmentRevision), targetPercent, targetKind, effectiveFrom: effectiveFrom(body.effectiveFrom) } };
}
