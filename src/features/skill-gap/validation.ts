import { invalid } from "@/features/auth/validation";
import { maxPreferredRoles, maxSkills, skillKey } from "./model";

export function readSkillGapPreferences(input: Record<string, unknown>) {
  const { expectedRevision, skills, roleCodes } = input;
  if (Object.keys(input).some((key) => !["expectedRevision", "skills", "roleCodes"].includes(key))) {
    invalid("Submit only your skills and preferred roles.");
  }
  if (typeof expectedRevision !== "number" || !Number.isInteger(expectedRevision) ||
    expectedRevision < 0 || expectedRevision >= 2147483647) invalid("Reload the skill profile and try again.");
  if (!Array.isArray(skills) || skills.length > maxSkills) invalid("Enter up to " + maxSkills + " technical skills.");
  const cleanSkills = skills.map((value: unknown) => {
    if (typeof value !== "string") invalid("Enter each technical skill as text.");
    const name = value.trim();
    if (!name || name.length > 80 || /\p{Cc}/u.test(name)) invalid("Use 1 to 80 characters per technical skill.");
    return name;
  });
  if (new Set(cleanSkills.map(skillKey)).size !== cleanSkills.length) invalid("Enter each technical skill once.");
  if (!Array.isArray(roleCodes) || roleCodes.length > maxPreferredRoles ||
    roleCodes.some((code: unknown) => typeof code !== "string" || !/^[a-z0-9][a-z0-9.-]{0,79}$/.test(code)) ||
    new Set(roleCodes).size !== roleCodes.length) invalid("Choose up to " + maxPreferredRoles + " available career roles.");
  return { expectedRevision, skills: cleanSkills, roleCodes: roleCodes as string[] };
}
