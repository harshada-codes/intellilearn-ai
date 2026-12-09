import { rolePaths } from "../auth/paths";
import { recommendCareerPaths } from "../career-guidance/model";
import { applicationStatus } from "../internships/model";
import { skillKey, type WorkspaceRecords } from "../skill-gap/model";

export const placementPath = rolePaths.student + "/placements";
export const placementApi = "/api/placements";
export const placementManageApi = placementApi + "/manage";
export const placementManagementRoles = ["recruiter", "placement_officer", "administrator"] as const;
export type PlacementManagementRole = typeof placementManagementRoles[number];
export const placementManagePath = (role: PlacementManagementRole) => rolePaths[role] + "/placements";
export const branchCodes = ["COMP", "IT", "AIDS", "MECH", "CIVIL", "ENTC"] as const;

export type Placement = {
  id: string;
  title: string;
  company: string;
  location: string | null;
  academic_eligibility: string | null;
  branch_names: string | null;
  branch_codes: string[];
  graduation_batches: number[];
  min_cgpa: number | null;
  cgpa_scale: number | null;
  criteria_complete: boolean;
  required_skills: string[];
  role_codes: string[];
  deadline_on: string | null;
  deadline_at: string | null;
  application_state: "accepting" | "closed" | "unknown";
  application_url: string | null;
  source_url: string;
  compensation: string | null;
  compensation_source_url: string | null;
  verified_at: string;
};

export type StudentPlacement = (Placement | { id: string; title: string; verified_at: null }) & { bookmarked: boolean };
export type ManagedPlacement = Omit<Placement, "verified_at"> & {
  verified_at: string | null;
  status: "draft" | "submitted" | "verified" | "published" | "withdrawn";
  revision: number;
};

export const eligibilityLabels = {
  eligible: "Eligible",
  ineligible: "Ineligible",
  undetermined: "Eligibility undetermined",
} as const;

export function skillAlternatives(skill: string) {
  return skill.split("|").map((entry) => entry.trim());
}

type AcademicEvidence = { branch: string | null; cgpa: number | null; cgpaScale: number | null };

export function assessEligibility(listing: Placement, academic?: AcademicEvidence) {
  const missing: string[] = [];
  const failed: string[] = [];
  const met: string[] = [];
  if (listing.branch_codes.length) {
    if (!academic?.branch) missing.push("A confirmed academic branch is unavailable.");
    else if (!listing.branch_codes.includes(academic.branch)) failed.push("Your confirmed branch falls outside the published branch requirement.");
    else met.push("Your confirmed branch meets the published branch requirement.");
  } else if (listing.branch_names) missing.push("Confirm the employer's accepted fields of study.");
  if (listing.graduation_batches.length) missing.push("A verified graduation batch is unavailable in Academic Profile.");
  if (listing.min_cgpa !== null) {
    if (academic?.cgpa == null || academic.cgpaScale !== listing.cgpa_scale) {
      missing.push("A released CGPA on the employer's stated scale is unavailable.");
    } else if (academic.cgpa < listing.min_cgpa) failed.push("Your released CGPA is below the published minimum.");
    else met.push("Your released CGPA meets the published minimum.");
  }
  if (!listing.criteria_complete) missing.push("Confirm the remaining eligibility conditions in the official posting.");
  const eligibility: keyof typeof eligibilityLabels = failed.length ? "ineligible" : missing.length ? "undetermined" : "eligible";
  return { eligibility, eligibilityReasons: [...failed, ...missing, ...met] };
}

const applicationOrder = { accepting: 0, unknown: 1, closed: 2, withdrawn: 3 };
const eligibilityOrder = { eligible: 0, undetermined: 1, ineligible: 2 };

export function rankPlacements(listings: StudentPlacement[], now: number, academic?: AcademicEvidence,
  profile?: { records: WorkspaceRecords; interests: string[] }) {
  const paths = profile ? recommendCareerPaths(profile.records, profile.interests) : [];
  const reported = new Set(profile?.records.skills.map(skillKey));
  const verified = new Set(profile?.records.competencies.map(({ name }) => skillKey(name)));
  return listings.map((listing) => {
    const application = applicationStatus(listing, now);
    const reasons: string[] = [];
    const matching: string[] = [];
    const missing: string[] = [];
    const practice: string[] = [];
    const priorities: string[] = [];
    const eligibility = "source_url" in listing ? assessEligibility(listing, academic)
      : { eligibility: "undetermined" as const, eligibilityReasons: [] };
    if (profile && "source_url" in listing) {
      const related = paths.filter(({ code }) => listing.role_codes.includes(code));
      for (const path of related) {
        if (path.preferred) reasons.push(path.name + " is one of your preferred career paths.");
        else if (path.matchedInterests.length) reasons.push(path.name + " aligns with your interests in " + path.matchedInterests.join(", ") + ".");
        else reasons.push("Related career path: " + path.name + ".");
      }
      for (const skill of listing.required_skills) {
        const choices = skillAlternatives(skill);
        const confirmed = choices.find((choice) => verified.has(skillKey(choice)));
        const selfReported = choices.find((choice) => reported.has(skillKey(choice)));
        if (confirmed) matching.push(confirmed + " (verified)");
        else if (selfReported) {
          matching.push(selfReported + " (self-reported)");
          practice.push(selfReported);
        } else missing.push(choices.join(" or "));
      }
      if (matching.length) reasons.push("Your profile includes " + matching.length + " of the listed skill areas.");
      if (!listing.required_skills.length) {
        priorities.push(...new Set(related.flatMap(({ missing }) => missing.map(({ name }) => name))));
      }
    }
    return { listing, application, ...eligibility, reasons, matching, missing, practice, priorities: priorities.slice(0, 3) };
  }).sort((left, right) => applicationOrder[left.application] - applicationOrder[right.application]
    || eligibilityOrder[left.eligibility] - eligibilityOrder[right.eligibility]
    || right.reasons.length - left.reasons.length
    || right.matching.length - left.matching.length
    || left.listing.title.localeCompare(right.listing.title));
}
