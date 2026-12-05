import { invalid, readOffset, readText, readUuid, RequestError } from "@/features/auth/validation";
import type { Json } from "@/lib/supabase/database.types";
import { actions, resources, type AcademicAction, type AcademicResource, type AcademicRole } from "./model";

const nil = "00000000-0000-0000-0000-000000000000";
type Parser = (value: unknown) => Json;
type Fields = Record<string, Parser>;
type Body = Record<string, unknown>;

const text: Parser = (value) => readText(value, "a value");
const optionalText: Parser = (value) => value == null || value === "" ? null : text(value);
const date: Parser = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) invalid("Enter a valid calendar date.");
  const parsed = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) invalid("Enter a valid calendar date.");
  return value;
};
const decimal: Parser = (value) => {
  if (typeof value !== "string" || value.length > 100 || !/^\d+(?:\.\d+)?$/.test(value)) invalid("Enter a nonnegative decimal number.");
  return value.replace(/^0+(?=\d)/, "").replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
};
const optionalDecimal: Parser = (value) => value == null || value === "" ? null : decimal(value);
const count: Parser = (value) => {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 2147483647) invalid("Enter a nonnegative whole number.");
  return value;
};
const revision: Parser = (value) => {
  if (count(value) === 0) invalid("Refresh this record before editing.");
  return value as number;
};

function choice<T extends string>(...values: T[]): Parser {
  return (value) => {
    if (typeof value !== "string" || !values.includes(value as T)) invalid("Choose a valid status.");
    return value;
  };
}

const list: Parser = (value) => {
  if (!Array.isArray(value) || value.length > 20) invalid("Enter up to 20 items.");
  return value.map((item) => {
    const label = readText(item, "an item");
    if (label.length > 80) invalid("Each item must be 80 characters or fewer.");
    return label;
  });
};

const goals: Parser = (value) => {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !value.trim() || value.trim().length > 1000 || /[\p{Cc}]/u.test(value)) invalid("Enter career goals up to 1,000 characters.");
  return value.trim();
};

function fields(body: Body, schema: Fields): Record<string, Json> {
  if (Object.keys(body).some((key) => !Object.hasOwn(schema, key))) invalid("An unexpected field was supplied.");
  return Object.fromEntries(Object.entries(schema).map(([key, parser]) => [key, parser(body[key])]));
}

const placement = { divisionId: readUuid, startsOn: date, endsBefore: date, rollNumber: optionalText };
const assessment = { assessmentKey: text, assessmentType: text, title: text, assessedOn: date, maximumMarks: decimal };
const mark = { observation: choice("scored", "absent", "unavailable"), obtainedMarks: optionalDecimal };
const attendance = { attendedSessions: count, totalSessions: count };
const result = {
  publishedOn: date, resultCode: optionalText, cgpa: optionalDecimal, cgpaScaleMax: optionalDecimal,
  sgpa: optionalDecimal, sgpaScaleMax: optionalDecimal,
};

function successor(value: unknown, correcting: boolean): Json {
  if (value == null) return null;
  if (typeof value !== "object" || Array.isArray(value)) invalid("Enter a valid successor placement.");
  const schema: Fields = correcting ? { ...placement, studentId: readUuid }
    : { divisionId: readUuid, endsBefore: date, rollNumber: optionalText };
  return fields(value as Body, schema);
}

const schemas: Record<AcademicAction, Fields> = {
  display_name: { fullName: text },
  profile_edit: { skills: list, interests: list, careerGoals: goals, expectedRevision: revision },
  student_create: { enrollmentNumber: text },
  student_correct: { enrollmentNumber: text },
  enrollment_create: placement,
  enrollment_correct: { startsOn: date, endsBefore: date, rollNumber: optionalText },
  enrollment_close: { endsBefore: date, endReason: choice("completed", "transfer", "withdrawal"), successor: (value) => successor(value, false) },
  enrollment_void: { successor: (value) => successor(value, true) },
  registration_create: { subjectId: readUuid },
  registration_void: {},
  assessment_create: { ...assessment, divisionId: readUuid, subjectId: readUuid },
  assessment_correct: assessment,
  assessment_void: {},
  mark_enter: { ...mark, assessmentId: readUuid },
  mark_correct: mark,
  mark_release: {},
  mark_void: {},
  attendance_enter: { ...attendance, attendedOn: date },
  attendance_correct: attendance,
  attendance_release: {},
  attendance_void: {},
  result_create: result,
  result_correct: result,
  result_release: {},
  result_void: {},
};

export function missing() {
  return new RequestError(404, "not_found", "This academic resource is unavailable.");
}

export function readAcademicQuery(role: AcademicRole, resource: string, params: URLSearchParams) {
  if (!(resources[role] as readonly string[]).includes(resource)) throw missing();
  for (const key of params.keys()) {
    if (!["scope", "offset", "q"].includes(key) || params.getAll(key).length !== 1) invalid("An unexpected query field was supplied.");
  }
  const noScope = ["profile", "student-options", "students", "divisions", "allocations"].includes(resource)
    || (role === "student" && resource === "enrollments");
  const scope = params.get("scope");
  const q = (params.get("q") ?? "").trim();
  if (q.length > 100 || /[\p{Cc}]/u.test(q)) invalid("Enter a search up to 100 characters.");
  if (noScope && scope != null) invalid("This resource does not accept a scope.");
  return { resource: resource as AcademicResource, scope: noScope ? nil : readUuid(scope), offset: readOffset(params.get("offset")), q };
}

export function readAcademicMutation(role: AcademicRole, value: string, body: Body) {
  if (!(actions[role] as readonly string[]).includes(value)) throw missing();
  const action = value as AcademicAction;
  if (action === "display_name" || action === "profile_edit") {
    return { action, target: nil, requestId: nil, input: fields(body, schemas[action]) };
  }
  const operation = action.split("_")[1];
  const updating = !["create", "enter"].includes(operation);
  const evidence: Fields = {
    verified: (value) => {
      if (value !== true) invalid("Verify this change against an institutional source.");
      return true;
    },
    sourceReference: text,
    requestId: readUuid,
  };
  const parsed = fields(body, {
    ...schemas[action], ...evidence,
    ...(action === "assessment_create" ? {} : { target: readUuid }),
    ...(role === "teacher" ? { assignmentId: readUuid } : {}),
    ...(updating ? { expectedRevision: revision } : {}),
    ...(["correct", "close", "void"].includes(operation) ? { reason: text } : {}),
  });
  const { target, requestId, ...input } = parsed;
  if ("observation" in input && ((input.observation === "scored") !== (input.obtainedMarks != null))) {
    invalid("Enter marks for a scored observation only.");
  }
  if ("attendedSessions" in input && Number(input.attendedSessions) > Number(input.totalSessions)) {
    invalid("Attended sessions cannot exceed expected sessions.");
  }
  return { action, target: (target as string | undefined) ?? nil, requestId: requestId as string, input };
}
