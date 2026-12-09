import "server-only";

import { operatorClient, type Identity } from "@/features/auth/server";
import { invalid, isUuid, RequestError } from "@/features/auth/validation";
import { skillKey } from "@/features/skill-gap/model";
import type { Json } from "@/lib/supabase/database.types";
import { modes, type ManagedOpportunity, type StudentOpportunity } from "./model";

export function hackathonsUnavailable() {
  return new RequestError(503, "hackathons_unavailable", "Hackathon opportunities are temporarily unavailable. Try again.");
}

export function readBookmark(input: Record<string, unknown>) {
  if (!isUuid(input.id) || typeof input.bookmarked !== "boolean" || Object.keys(input).length !== 2) {
    invalid("Choose an opportunity and bookmark action.");
  }
  return { id: input.id, bookmarked: input.bookmarked };
}

export function text(value: unknown, label: string, length: number) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > length ||
      [...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
    invalid("Enter " + label + " up to " + length + " characters.");
  }
  return value.trim();
}

export function officialUrl(value: unknown) {
  const input = text(value, "an official HTTPS URL", 2048);
  const parsed = URL.parse(input);
  if (!parsed || parsed.protocol !== "https:" || parsed.username || parsed.password ||
      !parsed.hostname.includes(".") || parsed.href.length > 2048) invalid("Enter a public HTTPS URL.");
  return parsed.href;
}

export function timestamp(value: unknown, label: string) {
  if (value === "") return null;
  const candidate = text(value, label, 25);
  const date = candidate.slice(0, 10);
  const calendar = new Date(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})$/.test(candidate) ||
      !Number.isFinite(Date.parse(candidate)) || !Number.isFinite(+calendar) ||
      calendar.toISOString().slice(0, 10) !== date || candidate.slice(11, 13) === "24") {
    invalid("Enter " + label + " as an ISO date and time with its official time zone offset.");
  }
  return new Date(candidate).toISOString();
}

export function tags(value: unknown, limit: number, label: string) {
  if (value === "") return [];
  const entries = text(value, label, 1500).split(",").map((part) => text(part, label, 80));
  if (entries.length > limit) invalid("Enter up to " + limit + " " + label + ".");
  return [...new Map(entries.map((entry) => [skillKey(entry), entry])).values()];
}

export function readOpportunity(input: Record<string, unknown>) {
  const fields = ["id", "revision", "name", "organizer", "domain", "mode", "eligibility", "opens_at",
    "deadline", "registration_url", "source_url", "topics", "role_codes", "verified", "closed_early"];
  const { id, revision, mode, verified, closed_early } = input;
  if (Object.keys(input).some((key) => !fields.includes(key)) ||
      (id !== undefined && (!isUuid(id) || typeof revision !== "number" ||
        !Number.isInteger(revision) || revision < 1 || revision >= 2147483647)) ||
      (id === undefined && revision !== undefined) ||
      typeof mode !== "string" || !Object.hasOwn(modes, mode) ||
      typeof verified !== "boolean" || typeof closed_early !== "boolean") invalid("Check the opportunity form.");
  const opens_at = timestamp(input.opens_at, "the registration opening");
  const deadline = timestamp(input.deadline, "the registration deadline");
  if (verified && !deadline) invalid("A verified opportunity needs a published registration deadline.");
  if (opens_at && deadline && opens_at >= deadline) invalid("Registration must open before the deadline.");
  const role_codes = tags(input.role_codes, 10, "career benchmark codes");
  if (role_codes.some((code) => !/^\d{2}-\d{4}\.\d{2}$/.test(code))) invalid("Enter valid career benchmark codes.");
  return {
    ...(typeof id === "string" && typeof revision === "number" ? { id, revision } : {}),
    name: text(input.name, "the event name", 200), organizer: text(input.organizer, "the organizer", 200),
    domain: text(input.domain, "the domain", 80), eligibility: text(input.eligibility, "the eligibility", 1000),
    mode, opens_at, deadline, registration_url: officialUrl(input.registration_url),
    source_url: officialUrl(input.source_url), topics: tags(input.topics, 20, "topics"), role_codes,
    verified, closed_early,
  };
}

export async function hackathonOperation(identity: Identity,
  action: "student" | "bookmark" | "administrator" | "save", input: Json = null) {
  const { data, error } = await operatorClient().rpc("hackathon_opportunities", {
    p_actor: identity.user, p_session: identity.session, p_action: action, p_input: input,
  });
  if (error?.code === "42501") throw new RequestError(403, "forbidden", "You do not have access to this action.");
  if (error?.code === "P0002") throw new RequestError(404, "opportunity_unavailable", "This opportunity is unavailable.");
  if (error?.message === "stale_opportunity") {
    throw new RequestError(409, "stale_opportunity", "This opportunity changed. Reload the page and try again.");
  }
  if (error?.code === "23505") throw new RequestError(409, "duplicate_opportunity", "This registration link is already listed.");
  if (error || data === null) throw hackathonsUnavailable();
  return data;
}

export async function studentOpportunities(identity: Identity) {
  const opportunities = await hackathonOperation(identity, "student") as StudentOpportunity[];
  return { opportunities, checkedAt: Date.now() };
}

export async function managedOpportunities(identity: Identity) {
  const opportunities = await hackathonOperation(identity, "administrator") as ManagedOpportunity[];
  return { opportunities, checkedAt: Date.now() };
}
