import { recommendCareerPaths } from "../career-guidance/model";
import { skillKey, type WorkspaceRecords } from "../skill-gap/model";

export const internshipPath = "/account/student/internships";
export const internshipAdminPath = "/account/administrator/internships";
export const internshipApi = "/api/internships";
export const internshipAdminApi = "/api/internships/manage";

export const workModes = { remote: "Remote", in_person: "In person", hybrid: "Hybrid" } as const;
export const applicationStates = { accepting: "Accepting applications", closed: "Closed", unknown: "Unconfirmed" } as const;
export const statuses = { ...applicationStates, withdrawn: "Unverified" } as const;
type Status = keyof typeof statuses;

export type Internship = {
  id: string;
  title: string;
  company: string;
  domain: string;
  location: string | null;
  mode: keyof typeof workModes | null;
  duration: string | null;
  eligibility: string | null;
  required_skills: string[];
  topics: string[];
  role_codes: string[];
  deadline_on: string | null;
  deadline_at: string | null;
  application_state: keyof typeof applicationStates;
  application_url: string | null;
  source_url: string;
  stipend: string | null;
  stipend_source_url: string | null;
  verified_at: string | null;
};

export type ManagedInternship = Internship & { revision: number };
export type StudentInternship = (Internship | Pick<Internship, "id" | "title" | "verified_at">) & { bookmarked: boolean };
export type InternshipProfile = { records: WorkspaceRecords; interests: string[] };

export function applicationStatus(listing: Pick<Internship, "verified_at" | "deadline_at" | "deadline_on" | "application_state">
  | Pick<Internship, "verified_at">, now: number): Status {
  if (!listing.verified_at || !("application_state" in listing)) return "withdrawn";
  if (listing.deadline_at && now >= Date.parse(listing.deadline_at)) return "closed";
  if (listing.deadline_on) {
    const today = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now);
    if (today > listing.deadline_on) return "closed";
  }
  return listing.application_state;
}

const priority: Record<Status, number> = { accepting: 0, unknown: 1, closed: 2, withdrawn: 3 };

export function rankInternships(listings: StudentInternship[], profile: InternshipProfile | undefined, now: number) {
  const paths = profile ? recommendCareerPaths(profile.records, profile.interests) : [];
  const reported = new Set(profile?.records.skills.map(skillKey));
  const verified = new Set(profile?.records.competencies.map(({ name }) => skillKey(name)));

  return listings.map((listing) => {
    const status = applicationStatus(listing, now);
    const reasons: string[] = [];
    const matching: string[] = [];
    const missing: string[] = [];
    const practice: string[] = [];
    const pathPriorities: string[] = [];
    if (!profile || !listing.verified_at || !("required_skills" in listing)) {
      return { listing, status, reasons, matching, missing, practice, pathPriorities };
    }

    const relatedPaths = paths.filter(({ code }) => listing.role_codes.includes(code));
    if (relatedPaths.length) {
      reasons.push("Related career paths: " + relatedPaths.map(({ name, preferred }) =>
        name + (preferred ? " (preferred)" : "")).join(", ") + ".");
    }
    const focus = new Map([listing.domain, ...listing.topics].map((topic) => [skillKey(topic), topic]));
    const interests = [...new Set(profile.interests.map(skillKey))].filter((key) => focus.has(key));
    if (interests.length) reasons.push("Shared interests: " + interests.map((key) => focus.get(key)).join(", ") + ".");
    const focusMatches = [...focus].filter(([key]) => verified.has(key) || reported.has(key));
    if (focusMatches.length) reasons.push("Profile skills relevant to the internship focus: " +
      focusMatches.map(([key, label]) => label + (verified.has(key) ? " (verified)" : " (self-reported)")).join(", ") + ".");

    for (const skill of listing.required_skills) {
      const key = skillKey(skill);
      if (verified.has(key)) matching.push(skill + " (verified)");
      else if (reported.has(key)) {
        matching.push(skill + " (self-reported)");
        practice.push(skill);
      } else missing.push(skill);
    }
    if (matching.length) reasons.push("Your profile includes " + matching.length + " of the listed required skills.");
    if (listing.required_skills.length === 0) {
      const gaps = relatedPaths.flatMap(({ missing }) => missing.map(({ name }) => name));
      pathPriorities.push(...[...new Set(gaps)].slice(0, 3));
    }

    return { listing, status, reasons, matching, missing, practice, pathPriorities };
  }).sort((left, right) => priority[left.status] - priority[right.status]
    || right.reasons.length - left.reasons.length
    || right.matching.length - left.matching.length
    || left.listing.title.localeCompare(right.listing.title));
}
