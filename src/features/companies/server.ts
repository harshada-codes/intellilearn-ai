import "server-only";

import { operatorClient, type Identity } from "@/features/auth/server";
import { invalid, isUuid, RequestError } from "@/features/auth/validation";
import { officialUrl, tags, text } from "@/features/hackathons/server";
import type { Json } from "@/lib/supabase/database.types";
import type { ManagedCompany, StudentCompany } from "./model";

const reviewActions = ["verify", "publish", "withdraw"] as const;
type ReviewAction = typeof reviewActions[number];
type Operation = ReviewAction | "save" | "student" | "manage" | "bookmark";
const fields = ["name", "domains", "summary", "website_url", "careers_url", "profile_source_url",
  "hiring_scope", "hiring_process", "hiring_source_url", "preparation"];

export function readCompanyChange(input: Record<string, unknown>) {
  const { id, revision, action } = input;
  const hasTarget = isUuid(id) && typeof revision === "number" &&
    Number.isInteger(revision) && revision > 0 && revision < 2147483647;
  if (!hasTarget && (id !== undefined || revision !== undefined || action !== "save")) invalid("Check the company revision.");
  const target = hasTarget ? { id, revision } : {};

  if (action !== "save") {
    const allowed = ["id", "revision", "action"];
    if (action === "verify") allowed.push("source_confirmed");
    if (!reviewActions.includes(action as ReviewAction) || Object.keys(input).some((key) => !allowed.includes(key)) ||
      (action === "verify" && input.source_confirmed !== true)) invalid("Check the review action and confirm the official sources.");
    return { action: action as ReviewAction, data: action === "verify" ? { ...target, source_confirmed: true } : target };
  }

  if (Object.keys(input).some((key) => !["id", "revision", "action", ...fields].includes(key))) invalid("Check the company form.");
  const prose = (value: unknown, label: string) =>
    text(typeof value === "string" ? value.replace(/\r?\n/g, " ") : value, label, 1500);
  const optionalText = (value: unknown, label: string) => value === "" ? null : text(value, label, 200);
  const hiring_scope = optionalText(input.hiring_scope, "the hiring scope");
  const hiring_process = input.hiring_process === "" ? null : prose(input.hiring_process, "the documented hiring process");
  const hiring_source_url = input.hiring_source_url === "" ? null : officialUrl(input.hiring_source_url);
  if (Boolean(hiring_scope) !== Boolean(hiring_process) || Boolean(hiring_process) !== Boolean(hiring_source_url)) {
    invalid("Provide the scope, process and official hiring source together.");
  }
  const domains = tags(input.domains, 10, "industry domains");
  if (domains.length === 0) invalid("Enter at least one industry domain.");

  return { action, data: {
    ...target,
    name: text(input.name, "the company name", 200),
    domains,
    summary: prose(input.summary, "the company overview"),
    website_url: officialUrl(input.website_url),
    careers_url: officialUrl(input.careers_url),
    profile_source_url: officialUrl(input.profile_source_url),
    hiring_scope, hiring_process, hiring_source_url,
    preparation: prose(input.preparation, "the interview preparation suggestions"),
  } } as const;
}

export function companiesUnavailable() {
  return new RequestError(503, "companies_unavailable", "Company information is temporarily unavailable.");
}

export async function companyOperation(identity: Identity, action: Operation, input: Json = null) {
  const { data, error } = await operatorClient().rpc("company_knowledge", {
    p_actor: identity.user, p_session: identity.session, p_action: action, p_input: input,
  });
  if (error?.code === "42501") throw new RequestError(403, "forbidden", "You do not have access to this action.");
  if (error?.code === "P0002") throw new RequestError(404, "company_unavailable", "This company is unavailable.");
  if (error?.code === "23505") throw new RequestError(409, "duplicate_company", "This company name is already in the catalog.");
  const conflicts: Record<string, string> = {
    stale_company: "This company changed. Reload the page and try again.",
    invalid_transition: "This action is unavailable for the current profile status.",
    verification_required: "Confirm the official sources before verifying.",
  };
  if (error && Object.hasOwn(conflicts, error.message)) throw new RequestError(409, error.message, conflicts[error.message]);
  if (error || data === null) throw companiesUnavailable();
  return data;
}

export async function studentCompanies(identity: Identity) {
  return await companyOperation(identity, "student") as StudentCompany[];
}

export async function managedCompanies(identity: Identity) {
  return await companyOperation(identity, "manage") as ManagedCompany[];
}
