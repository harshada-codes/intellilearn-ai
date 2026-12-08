import { isIP } from "node:net";
import { invalid, readText, readUuid } from "@/features/auth/validation";
import { resourceTypes } from "./model";

type Body = Record<string, unknown>;

function only(body: Body, ...names: string[]) {
  if (Object.keys(body).some((key) => !names.includes(key))) invalid("An unexpected field was supplied.");
}

export function onlyQuery(query: URLSearchParams, ...names: string[]) {
  for (const key of query.keys()) {
    if (!names.includes(key) || query.getAll(key).length !== 1) invalid("An unexpected or duplicate query parameter was supplied.");
  }
}

function whole(input: unknown, min: number, max: number, label: string) {
  if (typeof input !== "number" || !Number.isInteger(input) || input < min || input > max) {
    invalid("Enter " + label + " as a whole number between " + min + " and " + max + ".");
  }
  return input;
}

const uuid = (value: unknown) => readUuid(value).toLowerCase();
const revision = (value: unknown) => whole(value, 1, 2147483647, "a valid revision");

function day(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) invalid("Enter a valid study date.");
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) invalid("Enter a valid study date.");
  return value;
}

export function planInput(body: Body) {
  only(body, "requestId", "inputVersion", "expectedPlanId", "availability", "blockMinutes", "optionalRegistrationIds", "confirmReplacement");
  const { inputVersion, confirmReplacement = false } = body;
  if (typeof inputVersion !== "string" || !/^[a-f0-9]{64}$/.test(inputVersion)) invalid("Refresh the study recommendations.");
  if (typeof confirmReplacement !== "boolean") invalid("Confirm whether to replace the current plan.");
  if (!Array.isArray(body.optionalRegistrationIds)) invalid("Select registered subjects.");
  const optionalRegistrationIds = body.optionalRegistrationIds.map(uuid).sort();
  if (new Set(optionalRegistrationIds).size !== optionalRegistrationIds.length) invalid("Select each subject once.");
  const blockMinutes = whole(body.blockMinutes, 15, 60, "a study block");
  if (!Array.isArray(body.availability) || body.availability.length < 1 || body.availability.length > 7) invalid("Enter up to seven days of study availability.");
  const availability = body.availability.map((entry: unknown) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) invalid("Enter the minutes for each study date.");
    const fields = entry as Body;
    only(fields, "date", "minutes");
    return { date: day(fields.date), minutes: whole(fields.minutes, 0, 1440, "daily availability") };
  }).sort((a, b) => a.date.localeCompare(b.date));
  if (new Set(availability.map(({ date }) => date)).size !== availability.length) invalid("Enter availability once per day.");
  if (!availability.some(({ minutes }) => minutes >= blockMinutes)) invalid("Enter enough availability for at least one study block.");

  return { requestId: uuid(body.requestId), input: { inputVersion, confirmReplacement, availability, blockMinutes,
    expectedPlanId: body.expectedPlanId === null ? null : uuid(body.expectedPlanId), optionalRegistrationIds } };
}

export function taskInput(planId: string, taskId: string, body: Body) {
  only(body, "requestId", "status", "expectedRevision");
  if (body.status !== "planned" && body.status !== "completed") invalid("Choose a valid task status.");
  return { requestId: uuid(body.requestId), input: {
    planId: uuid(planId), taskId: uuid(taskId), expectedRevision: revision(body.expectedRevision), status: body.status,
  } };
}

function verifiedUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 1000 || !/^https:\/\/[^\\\s\p{Cc}]+$/iu.test(value)) invalid("Enter a public HTTPS URL.");
  const url = URL.parse(value);
  const hostname = url?.hostname.replace(/\.$/, "") ?? "";
  if (!url || url.protocol !== "https:" || url.username || url.password || !hostname.includes(".") ||
      isIP(hostname) || /\.(?:local|localhost)$/i.test(hostname) || url.href.length > 1000) invalid("Enter a public HTTPS URL.");
  return url.href;
}

export function resourceInput(body: Body) {
  const { action } = body;
  if (action !== "create" && action !== "replace" && action !== "retire") invalid("Choose a resource operation.");
  const catalogFields = ["title", "type", "url", "reference", "applicabilityReference"];
  only(body, "action", "requestId", "verified", "sourceReference",
    ...(action === "create" ? ["subjectId"] : ["resourceId", "expectedRevision", "reason"]),
    ...(action === "retire" ? [] : catalogFields));
  if (body.verified !== true) invalid("Confirm your verification against the cited source.");
  const common = { verified: true, sourceReference: readText(body.sourceReference, "the source reference") };
  const scope = action === "create" ? { subjectId: uuid(body.subjectId) } : {
    resourceId: uuid(body.resourceId), expectedRevision: revision(body.expectedRevision), reason: readText(body.reason, "a reason"),
  };
  const requestId = uuid(body.requestId);
  if (action === "retire") return { action, requestId, input: { ...common, ...scope } };
  const { type } = body;
  if (typeof type !== "string" || !Object.hasOwn(resourceTypes, type)) invalid("Choose a supported resource type.");
  if ((body.url == null) === (body.reference == null)) invalid("Enter one HTTPS URL or one resource reference.");
  const location = body.url != null ? { url: verifiedUrl(body.url) } : { reference: readText(body.reference, "the resource reference") };
  return { action, requestId, input: { ...common, ...scope, ...location, type, title: readText(body.title, "the resource title"),
    applicabilityReference: readText(body.applicabilityReference, "the syllabus or subject reference") } };
}
