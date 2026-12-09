export const skillGapPath = "/account/student/skill-gap";
export const skillGapApi = "/api/skill-gap";
export const maxSkills = 20;
export const maxPreferredRoles = 10;

type Resource = { title: string; url: string; publisher: string; verifiedOn: string };
type Skill = { code: string; name: string };
type Requirement = Skill & { resources: Resource[] };
type Competency = Skill & { issuer: string; reference: string; verifiedOn: string };

type CareerRole = {
  code: string;
  name: string;
  sourceLabel: string;
  sourceUrl: string;
  verifiedOn: string;
  requirements: Requirement[];
};

export type WorkspaceRecords = {
  skills: string[];
  roleCodes: string[];
  revision: number;
  competencies: Competency[];
  roles: CareerRole[];
};

export function skillKey(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

export function compareCareerRoles({ roles, skills, competencies }: Pick<WorkspaceRecords, "roles" | "skills" | "competencies">) {
  const reported = new Set(skills.map(skillKey));
  const verified = new Set(competencies.map(({ code }) => code));
  return roles.map(({ requirements, ...role }) => {
    const verifiedMatches: Requirement[] = [];
    const reportedMatches: Requirement[] = [];
    const missing: Requirement[] = [];
    for (const requirement of requirements) {
      if (verified.has(requirement.code)) verifiedMatches.push(requirement);
      else if (reported.has(skillKey(requirement.name))) reportedMatches.push(requirement);
      else missing.push(requirement);
    }
    return { ...role, verifiedMatches, reportedMatches, missing };
  });
}

export function buildWorkspace({ roles, skills, competencies, roleCodes, revision }: WorkspaceRecords) {
  const preferred = new Set(roleCodes);
  const analyses = compareCareerRoles({ roles: roles.filter(({ code }) => preferred.has(code)), skills, competencies });

  return {
    skills, competencies, roleCodes, revision, analyses,
    roles: roles.map(({ code, name }) => ({ code, name })),
    skillSuggestions: [...new Set(roles.flatMap(({ requirements }) => requirements.map(({ name }) => name)))].sort(),
  };
}

export type SkillGapWorkspace = ReturnType<typeof buildWorkspace>;
export type CareerRoleComparison = ReturnType<typeof compareCareerRoles>[number];
