import { recommendCareerPaths } from "../career-guidance/model";
import { compareCareerRoles, skillKey, type WorkspaceRecords } from "../skill-gap/model";
import { projectIdeas } from "./catalog";

function words(value: string) {
  return " " + skillKey(value).replace(/[^\p{L}\p{N}+#]+/gu, " ").trim() + " ";
}

export function recommendProjects(records: WorkspaceRecords, interests: string[], goal: string) {
  const paths = recommendCareerPaths(records, interests);
  const comparisons = compareCareerRoles(records);
  const reported = new Set(records.skills.map(skillKey));
  const verified = new Set(records.competencies.map(({ code }) => code));
  const goalWords = words(goal);

  return projectIdeas.map((idea) => {
    const path = paths.find(({ code }) => code === idea.roleCode);
    const comparison = comparisons.find(({ code }) => code === idea.roleCode);
    const codes = new Set(idea.skills.map(({ code }) => code));
    const skills = idea.skills.filter(({ code, name }) => verified.has(code) || reported.has(skillKey(name)));
    const missing = comparison?.missing.filter(({ code }) => codes.has(code)) ?? [];
    const topics = new Set([...idea.topics, ...idea.skills.map(({ name }) => skillKey(name))]);
    const benchmarkSkillNames = new Set(comparison
      ? [...comparison.missing, ...comparison.reportedMatches, ...comparison.verifiedMatches].map(({ name }) => skillKey(name))
      : []);
    const roleInterests = path?.matchedInterests.filter((interest) => !benchmarkSkillNames.has(skillKey(interest))) ?? [];
    const matchedInterests = [...new Map([
      ...interests.filter((interest) => topics.has(skillKey(interest))), ...roleInterests,
    ].map((interest) => [skillKey(interest), interest])).values()];
    const goalTopics = [...topics].filter((topic) => topic.length > 1 && goalWords.includes(words(topic)));
    const resources = new Map([...idea.resources, ...[
      ...missing, ...(comparison?.reportedMatches ?? []), ...(comparison?.verifiedMatches ?? []),
    ].filter(({ code }) => codes.has(code)).flatMap(({ resources }) => resources)].map((resource) => [resource.url, resource]));

    return {
      idea, path, matchedInterests, goalTopics,
      verifiedSkills: skills.filter(({ code }) => verified.has(code)).map(({ name }) => name),
      reportedSkills: skills.filter(({ code }) => !verified.has(code)).map(({ name }) => name),
      missingSkills: missing.map(({ name }) => name),
      resources: [...resources.values()],
    };
  }).filter(({ path, matchedInterests, goalTopics, verifiedSkills, reportedSkills }) =>
    path?.preferred || matchedInterests.length || goalTopics.length || verifiedSkills.length || reportedSkills.length)
    .sort((left, right) =>
      Number(!!right.path?.preferred) - Number(!!left.path?.preferred)
      || (right.matchedInterests.length + right.goalTopics.length) - (left.matchedInterests.length + left.goalTopics.length)
      || right.missingSkills.length - left.missingSkills.length
      || right.verifiedSkills.length - left.verifiedSkills.length
      || right.reportedSkills.length - left.reportedSkills.length);
}
