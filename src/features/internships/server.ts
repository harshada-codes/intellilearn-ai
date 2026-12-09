import "server-only";

import { operatorClient, type Identity } from "@/features/auth/server";
import { invalid, isUuid, RequestError } from "@/features/auth/validation";
import { officialUrl, tags, text, timestamp } from "@/features/hackathons/server";
import type { Json } from "@/lib/supabase/database.types";
import { applicationStates, workModes, type ManagedInternship, type StudentInternship } from "./model";

export function internshipsUnavailable() {
  return new RequestError(503, "internships_unavailable", "The internship catalog is temporarily unavailable. Try again.");
}

export function readInternship(input: Record<string, unknown>) {
  const { id, revision, mode, verified, application_state, stipend_verified, withdraw } = input;
  if (id !== undefined && (!isUuid(id) || typeof revision !== "number" ||
      !Number.isInteger(revision) || revision < 1 || revision >= 2147483647)) invalid("Check the listing revision.");
  if (withdraw === true) {
    if (typeof id !== "string" || typeof revision !== "number" ||
        Object.keys(input).some((key) => !["id", "revision", "withdraw"].includes(key))) invalid("Choose a listing to withdraw.");
    return { id, revision, withdraw };
  }
  const fields = [
    "id", "revision", "title", "company", "domain", "location", "mode", "duration", "eligibility",
    "required_skills", "topics", "role_codes", "deadline", "application_state", "application_url", "source_url",
    "stipend", "stipend_source_url", "stipend_verified", "verified",
  ];
  if (Object.keys(input).some((key) => !fields.includes(key)) || (id === undefined && revision !== undefined) ||
      typeof mode !== "string" || (mode !== "" && !Object.hasOwn(workModes, mode)) ||
      typeof application_state !== "string" || !Object.hasOwn(applicationStates, application_state) ||
      typeof verified !== "boolean" || typeof stipend_verified !== "boolean") invalid("Check the internship form.");

  const optional = (value: unknown, label: string, limit: number) => value === "" ? null : text(value, label, limit);
  const optionalUrl = (value: unknown) => value === "" ? null : officialUrl(value);
  const role_codes = tags(input.role_codes, 10, "career benchmark codes");
  if (role_codes.some((code) => !/^\d{2}-\d{4}\.\d{2}$/.test(code))) invalid("Enter valid career benchmark codes.");

  const deadline = input.deadline;
  const deadline_on = typeof deadline === "string" && /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null;
  if (deadline_on) timestamp(deadline_on + "T00:00Z", "the application deadline");
  const stipend = optional(input.stipend, "the stipend", 200);
  const stipend_source_url = optionalUrl(input.stipend_source_url);
  if (Boolean(stipend) !== Boolean(stipend_source_url)) invalid("Enter stipend details together with their official source.");
  if (verified && stipend && !stipend_verified) invalid("Confirm the stipend against its official source before publishing.");

  return {
    ...(typeof id === "string" && typeof revision === "number" ? { id, revision } : {}),
    title: text(input.title, "the internship title", 200),
    company: text(input.company, "the employer", 200),
    domain: text(input.domain, "the domain", 80),
    location: optional(input.location, "the location", 200),
    mode: mode || null,
    duration: optional(input.duration, "the duration", 100),
    eligibility: optional(input.eligibility, "the eligibility", 1000),
    required_skills: tags(input.required_skills, 20, "required skills"),
    topics: tags(input.topics, 20, "focus areas"),
    role_codes, deadline_on,
    deadline_at: deadline_on ? null : timestamp(deadline, "the application deadline"),
    application_state,
    application_url: optionalUrl(input.application_url),
    source_url: officialUrl(input.source_url),
    stipend, stipend_source_url, verified,
  };
}

export async function internshipOperation(identity: Identity,
  action: "student" | "bookmark" | "administrator" | "save", input: Json = null) {
  const { data, error } = await operatorClient().rpc("internship_opportunities", {
    p_actor: identity.user, p_session: identity.session, p_action: action, p_input: input,
  });
  if (error?.code === "42501") throw new RequestError(403, "forbidden", "You do not have access to this action.");
  if (error?.code === "P0002") throw new RequestError(404, "opportunity_unavailable", "This internship is unavailable.");
  if (error?.message === "stale_opportunity") {
    throw new RequestError(409, "stale_opportunity", "This internship changed. Reload the page and try again.");
  }
  if (error?.code === "23505") throw new RequestError(409, "duplicate_opportunity", "This source and internship title are already listed.");
  if (error || data === null) throw internshipsUnavailable();
  return data;
}

export async function studentInternships(identity: Identity) {
  const listings = await internshipOperation(identity, "student") as StudentInternship[];
  return { listings, checkedAt: Date.now() };
}

export async function managedInternships(identity: Identity) {
  return await internshipOperation(identity, "administrator") as ManagedInternship[];
}
