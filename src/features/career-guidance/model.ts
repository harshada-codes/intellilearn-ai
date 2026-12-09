import { compareCareerRoles, skillKey, type WorkspaceRecords } from "../skill-gap/model";

export const careerGuidancePath = "/account/student/career-guidance";

function roleInterestKey(value: string) {
  return skillKey(value)
    .replace(/\bdevelopers?$/u, "development")
    .replace(/\bscientists?$/u, "science");
}

export function recommendCareerPaths(records: WorkspaceRecords, interests: string[]) {
  const preferred = new Set(records.roleCodes);
  const interestEntries = [...new Map(interests.filter((interest) => skillKey(interest)).map((interest) =>
    [skillKey(interest), interest] as const))];

  const paths = compareCareerRoles(records).map((role) => {
    const skillNames = new Set([...role.missing, ...role.reportedMatches, ...role.verifiedMatches]
      .map(({ name }) => skillKey(name)));
    const roleName = roleInterestKey(role.name);
    const matchedInterests = interestEntries.filter(([key]) =>
      skillNames.has(key) || roleInterestKey(key) === roleName || roleInterestKey(key + "s") === roleName)
      .map(([, interest]) => interest);
    return { ...role, preferred: preferred.has(role.code), matchedInterests };
  });

  // Group by the source of the recommendation. Retain catalog order within each group.
  return paths.sort((left, right) =>
    Number(right.preferred) - Number(left.preferred)
    || Number(right.matchedInterests.length > 0) - Number(left.matchedInterests.length > 0)
    || Number(right.verifiedMatches.length > 0) - Number(left.verifiedMatches.length > 0)
    || Number(right.reportedMatches.length > 0) - Number(left.reportedMatches.length > 0))
    .filter((role) => role.preferred || role.matchedInterests.length || role.verifiedMatches.length || role.reportedMatches.length);
}
