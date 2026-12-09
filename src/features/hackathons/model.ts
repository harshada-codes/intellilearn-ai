import { recommendCareerPaths } from "../career-guidance/model";
import { skillKey, type WorkspaceRecords } from "../skill-gap/model";

export const hackathonPath = "/account/student/hackathons";
export const hackathonAdminPath = "/account/administrator/hackathons";
export const hackathonApi = "/api/hackathons";
export const hackathonAdminApi = "/api/hackathons/manage";

export const modes = { online: "Online", in_person: "In person", hybrid: "Hybrid" } as const;
export const statuses = { open: "Open", upcoming: "Upcoming", closed: "Closed", unverified: "Unverified" } as const;
type Mode = keyof typeof modes;
type Status = keyof typeof statuses;

export type Opportunity = {
  id: string;
  name: string;
  organizer: string;
  domain: string;
  mode: Mode;
  eligibility: string;
  opens_at: string | null;
  deadline: string | null;
  registration_url?: string;
  source_url?: string;
  topics: string[];
  role_codes: string[];
  verified_at: string | null;
  closed_early: boolean;
};

export type StudentOpportunity = Opportunity & { bookmarked: boolean };
export type ManagedOpportunity = Opportunity & { revision: number };
export type Profile = { records: WorkspaceRecords; interests: string[]; goal: string };

export function registrationStatus(opportunity: Opportunity, now: number): Status {
  if (!opportunity.verified_at || !opportunity.deadline) return "unverified";
  if (opportunity.closed_early || now >= Date.parse(opportunity.deadline)) return "closed";
  if (opportunity.opens_at && now < Date.parse(opportunity.opens_at)) return "upcoming";
  return "open";
}

const priority: Record<Status, number> = { open: 0, upcoming: 1, closed: 2, unverified: 3 };

function words(value: string) {
  return " " + skillKey(value).replace(/[^\p{L}\p{N}+#]+/gu, " ").trim() + " ";
}

export function rankOpportunities(opportunities: StudentOpportunity[], profile: Profile | undefined, now: number) {
  const paths = profile ? recommendCareerPaths(profile.records, profile.interests) : [];
  return opportunities.map((opportunity) => {
    const status = registrationStatus(opportunity, now);
    const reasons: string[] = [];
    if (!profile || (status !== "open" && status !== "upcoming")) return { opportunity, status, reasons };

    const topics = new Set([opportunity.domain, ...opportunity.topics].map(skillKey));
    const matches = (values: string[]) => [...new Set(values.filter((value) => topics.has(skillKey(value))))];
    const preferred = paths.filter((path) => path.preferred && opportunity.role_codes.includes(path.code));
    const interests = matches(profile.interests);
    const verified = matches(profile.records.competencies.map(({ name }) => name));
    const reported = matches(profile.records.skills).filter((value) => !verified.some((skill) => skillKey(skill) === skillKey(value)));
    const goal = words(profile.goal);
    const goalTopics = [...topics].filter((topic) => /[\p{L}\p{N}]/u.test(topic) && goal.includes(words(topic)));
    if (preferred.length) reasons.push("Fits your preferred career paths (" + preferred.map(({ name }) => name).join(", ") + ").");
    if (interests.length) reasons.push("Matches your interests (" + interests.join(", ") + ").");
    if (verified.length) reasons.push("Applies your verified skills (" + verified.join(", ") + ").");
    if (reported.length) reasons.push("Builds on skills you reported (" + reported.join(", ") + ").");
    if (goalTopics.length) reasons.push("Connects to your career goals (" + goalTopics.join(", ") + ").");
    return { opportunity, status, reasons };
  }).sort((left, right) => priority[left.status] - priority[right.status] || right.reasons.length - left.reasons.length
    || Date.parse(left.opportunity.deadline ?? "") - Date.parse(right.opportunity.deadline ?? "")
    || left.opportunity.name.localeCompare(right.opportunity.name));
}
