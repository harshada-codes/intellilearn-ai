import "server-only";

import { operatorClient, type Identity } from "@/features/auth/server";
import { invalid, isUuid, RequestError } from "@/features/auth/validation";
import { academicProfile, academicRows } from "@/features/dashboard/data";
import { officialUrl, tags, text, timestamp } from "@/features/hackathons/server";
import { applicationStates } from "@/features/internships/model";
import { readSkillGapRecords } from "@/features/skill-gap/server";
import type { Json } from "@/lib/supabase/database.types";
import { branchCodes, skillAlternatives, type ManagedPlacement, type StudentPlacement } from "./model";

const controls = ["submit", "verify", "publish", "withdraw"] as const;
type Control = typeof controls[number];
type Operation = Control | "student" | "manage" | "save" | "bookmark";
const formFields = [
  "title", "company", "location", "academic_eligibility", "branch_names", "branch_codes", "graduation_batches",
  "min_cgpa", "cgpa_scale", "criteria_complete", "required_skills", "role_codes", "deadline", "application_state",
  "application_url", "source_url", "compensation", "compensation_source_url",
];

export function placementUnavailable() {
  return new RequestError(503, "placements_unavailable", "Placement opportunities are temporarily unavailable.");
}

export function readPlacementChange(input: Record<string, unknown>, recruiter: boolean) {
  const { action, id, revision } = input;
  const hasTarget = isUuid(id) && typeof revision === "number" &&
    Number.isInteger(revision) && revision > 0 && revision < 2147483647;
  if ((id !== undefined || revision !== undefined) && !hasTarget) invalid("Check the listing revision.");
  const target = hasTarget ? { id, revision } : {};

  if (action !== "save") {
    const fields = ["action", "id", "revision"];
    if (action === "verify") fields.push("source_confirmed", "compensation_confirmed");
    if (!hasTarget || !controls.includes(action as Control) || Object.keys(input).some((key) => !fields.includes(key)) ||
      (action === "verify" && (input.source_confirmed !== true || typeof input.compensation_confirmed !== "boolean"))) {
      invalid("Check the review action and source confirmations.");
    }
    return {
      action: action as Control,
      data: action === "verify" ? {
        ...target, source_confirmed: true, compensation_confirmed: input.compensation_confirmed as boolean,
      } : target,
    };
  }

  const { application_state, criteria_complete } = input;
  if (Object.keys(input).some((key) => !["action", "id", "revision", ...formFields].includes(key)) ||
    typeof application_state !== "string" || !Object.hasOwn(applicationStates, application_state) ||
    typeof criteria_complete !== "boolean" || (recruiter && input.company !== undefined)) invalid("Check the placement form.");

  const optional = (value: unknown, label: string, max: number) => value === "" ? null : text(value, label, max);
  const url = (value: unknown) => value === "" ? null : officialUrl(value);
  const requiredBranches = tags(input.branch_codes, branchCodes.length, "eligible branch codes").map((code) => code.toUpperCase());
  if (requiredBranches.some((code) => !(branchCodes as readonly string[]).includes(code))) invalid("Use recognized branch codes.");
  const batches = tags(input.graduation_batches, 10, "graduation batch years");
  if (batches.some((year) => !/^\d{4}$/.test(year) || +year < 1900)) invalid("Enter four-digit graduation batch years.");
  const role_codes = tags(input.role_codes, 10, "career benchmark codes");
  if (role_codes.some((code) => !/^\d{2}-\d{4}\.\d{2}$/.test(code))) invalid("Enter valid career benchmark codes.");
  const required_skills = tags(input.required_skills, 20, "required skill areas");
  if (required_skills.some((skill) => skillAlternatives(skill).some((choice) => !choice))) {
    invalid("Enter a skill on each side of an alternatives separator.");
  }

  const { min_cgpa, cgpa_scale, deadline } = input;
  const isDecimal = (value: unknown): value is string => typeof value === "string" && /^\d{1,3}(\.\d{1,4})?$/.test(value);
  if (!(min_cgpa === "" && cgpa_scale === "") &&
    (!isDecimal(min_cgpa) || !isDecimal(cgpa_scale) || +cgpa_scale <= 0 || +cgpa_scale > 100 || +min_cgpa > +cgpa_scale)) {
    invalid("Enter a minimum CGPA and its official scale together.");
  }

  const compensation = optional(input.compensation, "the published salary or CTC", 200);
  const compensation_source_url = url(input.compensation_source_url);
  if (Boolean(compensation) !== Boolean(compensation_source_url)) invalid("Enter compensation with its official source.");

  const deadline_on = typeof deadline === "string" && /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null;
  if (deadline_on) timestamp(deadline_on + "T00:00Z", "the application deadline");
  const branch_names = optional(input.branch_names, "the published branches or fields of study", 200);
  const academic_eligibility = optional(input.academic_eligibility, "the published academic eligibility", 1000);
  if (criteria_complete && !academic_eligibility) invalid("Describe the published academic criteria before marking them fully captured.");

  return { action, data: {
    ...target,
    title: text(input.title, "the job role", 200),
    company: recruiter ? null : text(input.company, "the company name", 200),
    location: optional(input.location, "the location", 200),
    academic_eligibility, branch_names, branch_codes: requiredBranches,
    graduation_batches: batches.map(Number), min_cgpa: min_cgpa === "" ? null : Number(min_cgpa),
    cgpa_scale: cgpa_scale === "" ? null : Number(cgpa_scale), criteria_complete,
    required_skills, role_codes,
    deadline_on, deadline_at: deadline_on ? null : timestamp(deadline, "the application deadline"),
    application_state, application_url: url(input.application_url), source_url: officialUrl(input.source_url),
    compensation, compensation_source_url,
  } } as const;
}

export async function placementOperation(identity: Identity, action: Operation, input: Json = null) {
  const { data, error } = await operatorClient().rpc("placement_opportunities", {
    p_actor: identity.user, p_session: identity.session, p_action: action, p_input: input,
  });
  if (error?.code === "42501") throw new RequestError(403, "forbidden", "You do not have access to this action.");
  if (error?.code === "P0002") throw new RequestError(404, "opportunity_unavailable", "This placement is unavailable.");
  const conflicts: Record<string, string> = {
    stale_opportunity: "This listing changed. Reload the page and try again.",
    invalid_transition: "This action is unavailable for the current listing status.",
    verification_required: "Confirm the official listing and any published compensation before verifying.",
  };
  if (error && Object.hasOwn(conflicts, error.message)) throw new RequestError(409, error.message, conflicts[error.message]);
  if (error?.code === "23505") throw new RequestError(409, "duplicate_opportunity", "This source and role are already listed.");
  if (error || data === null) throw placementUnavailable();
  return data;
}

export async function studentPlacements(identity: Identity) {
  const listings = await placementOperation(identity, "student") as StudentPlacement[];
  return { listings, checkedAt: Date.now() };
}

export async function managedPlacements(identity: Identity) {
  return await placementOperation(identity, "manage") as { company: string | null; listings: ManagedPlacement[] };
}

export async function placementSkills(identity: Identity) {
  const [records, profile] = await Promise.all([readSkillGapRecords(identity), academicProfile(identity)]);
  return { records, interests: Array.isArray(profile.interests) ? profile.interests : [] };
}

export async function placementAcademicEvidence(identity: Identity) {
  const { items } = await academicRows(identity, "student", "enrollments");
  const enrollment = items.find((row) => row.status === "current") ??
    items.find((row) => row.status === "ended" && row.end_reason === "completed" && row.semester === 8);
  if (typeof enrollment?.id !== "string") return { branch: null, cgpa: null, cgpaScale: null };
  const { items: results } = await academicRows(identity, "student", "results", enrollment.id);
  const result = results[0];
  return {
    branch: typeof enrollment.branch === "string" ? enrollment.branch : null,
    cgpa: typeof result?.cgpa === "string" ? Number(result.cgpa) : null,
    cgpaScale: typeof result?.cgpa_scale_max === "string" ? Number(result.cgpa_scale_max) : null,
  };
}
