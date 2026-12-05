import { invalid, readOffset, readText, RequestError, isUuid } from "@/features/auth/validation";
import type { Json } from "@/lib/supabase/database.types";
import { sections, type AdminList, type ListQuery } from "./model";

export const missing = () => new RequestError(404, "not_found", "This institutional record or operation is unavailable.");

const scope = ["branchId", "semesterId"] as const;
const allowedQuery = {
  branches: ["q"],
  sessions: ["q", "offset", "status"],
  semesters: ["q"],
  divisions: ["q", "offset", "academicYearId", ...scope],
  subjects: ["q", "offset", ...scope, "status"],
  assignments: ["q", "offset", "academicYearId", ...scope, "divisionId", "subjectId", "teacherId", "status"],
  "teacher-options": ["q", "offset"],
  mine: ["offset"],
} as const;
const statuses = {
  sessions: ["upcoming", "current", "ended"],
  subjects: ["available", "archived"],
  assignments: ["active", "inactive"],
} as const;

export function adminList(value: string | undefined): AdminList {
  const section = sections.find(({ id }) => id === value);
  if (section) return section.id;
  if (value === "teacher-options") return value;
  throw missing();
}

function uuid(value: unknown, field: string) {
  if (!isUuid(value)) invalid("Choose a valid " + field + ".");
  return value.toLowerCase();
}

export function parseList(section: AdminList | "mine", params: URLSearchParams): ListQuery {
  const allowed: readonly string[] = allowedQuery[section];
  const result: ListQuery = { offset: 0 };
  for (const [key, value] of params) {
    if (!allowed.includes(key) || params.getAll(key).length !== 1) invalid("The list filters are invalid.");
    if (key === "offset") {
      result.offset = readOffset(value);
    } else if (key === "q") {
      if (value.trim()) {
        result.q = readText(value, "a search term");
        if (result.q.length > 100) invalid("Enter a search term up to 100 characters.");
      }
    } else if (key === "status") {
      const valid: readonly string[] = statuses[section as keyof typeof statuses] ?? [];
      if (!valid.includes(value)) invalid("Choose a valid status.");
      result.status = value;
    } else {
      result[key as keyof Omit<ListQuery, "offset">] = uuid(value, key);
    }
  }
  return result;
}

const writes = {
  sessions: { create: "session_created", edit: "session_corrected" },
  divisions: { create: "division_created", edit: "division_corrected" },
  subjects: { create: "subject_created", edit: "subject_corrected", archive: "subject_archived" },
  assignments: { create: "assignment_created", activate: "assignment_activated", deactivate: "assignment_deactivated" },
} as const;

type Action = typeof writes[keyof typeof writes];
type ActionName<T> = T extends Action ? T[keyof T] : never;
type Mutation = {
  action: ActionName<Action>;
  status: 200 | 201;
  requestId: string;
  target: string | null;
  input: Json;
};

function calendarDate(value: unknown) {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) invalid("Enter a valid calendar date.");
  const date = new Date(value + "T00:00:00Z");
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) invalid("Enter a valid calendar date.");
  return value;
}

function recordVersion(value: unknown) {
  if (typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    Number.isNaN(Date.parse(value))) invalid("Refresh the list and select the record again.");
  return value;
}

export function parseMutation(method: string, [section, id, transition, ...extra]: string[], fields: Record<string, unknown>): Mutation {
  if (extra.length || !section || !Object.hasOwn(writes, section)) throw missing();
  const actions = writes[section as keyof typeof writes];
  const operation = method === "PATCH" && id && !transition ? "edit" :
    method === "POST" && !id ? "create" : method === "POST" && id && transition ? transition : "";
  if (!Object.hasOwn(actions, operation) || (transition && !["archive", "activate", "deactivate"].includes(transition))) throw missing();
  const action = (actions as Record<string, Mutation["action"]>)[operation];
  const target = operation === "create" ? null : uuid(id, "record");
  const requestId = uuid(fields.requestId, "request ID");
  const input: Record<string, string | boolean> = {};
  if (operation !== "create") input.expectedUpdatedAt = recordVersion(fields.expectedUpdatedAt);
  if (operation !== "archive" && operation !== "deactivate") {
    if (fields.verified !== true) invalid("Confirm that you checked the authorized institutional source.");
    input.verified = true;
    input.sourceReference = readText(fields.sourceReference, "a source reference");
  }
  if (transition) {
    if (fields.confirmed !== true) invalid("Confirm the change to continue.");
    input.confirmed = true;
  } else if (section === "assignments") {
    input.teacherId = uuid(fields.teacherId, "Teacher");
    input.subjectId = uuid(fields.subjectId, "subject");
    input.divisionId = uuid(fields.divisionId, "division");
  } else if (section === "sessions") {
    input.name = readText(fields.name, "a session name");
    input.startsOn = calendarDate(fields.startsOn);
    input.endsOn = calendarDate(fields.endsOn);
    if (input.endsOn <= input.startsOn) invalid("The end date must be after the start date.");
  } else {
    input.branchId = uuid(fields.branchId, "branch");
    input.semesterId = uuid(fields.semesterId, "semester");
    if (section === "divisions") {
      input.academicYearId = uuid(fields.academicYearId, "academic session");
      if (fields.label !== "A" && fields.label !== "B") invalid("Choose division A or B.");
      input.label = fields.label;
    } else {
      input.code = readText(fields.code, "a subject code");
      input.name = readText(fields.name, "a subject name");
    }
  }

  if (Object.keys(fields).some((key) => key !== "requestId" && !Object.hasOwn(input, key))) {
    invalid("The form contains an unexpected field.");
  }
  return { action, status: operation === "create" ? 201 : 200, target, requestId, input };
}
