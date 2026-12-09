import assert from "node:assert/strict";
import test from "node:test";
import { buildWorkspace } from "../../src/features/skill-gap/model.ts";

const skills = ["  Ｐython ", "Go", "Git"];
const competencies = [{ code: "git", name: "Git", issuer: "Fixture issuer", reference: "Fixture evidence", verifiedOn: "2026-01-01" }];
const reference = { title: "SQL guide", url: "https://example.test/sql", publisher: "Fixture publisher", verifiedOn: "2026-01-01" };
const requirements = [
  { code: "git", name: "Git", resources: [] },
  { code: "python", name: "Python", resources: [] },
  { code: "sql", name: "SQL", resources: [reference] },
];
const role = { code: "selected", name: "Fixture role", sourceLabel: "Fixture benchmark", sourceUrl: "https://example.test",
  verifiedOn: "2026-01-01", requirements };
const snapshot = { skills, competencies, roles: [role, { ...role, code: "unselected" }], roleCodes: ["selected", "retired"], revision: 2 };

test("saved roles show verified, self-reported and missing skills with mapped resources", () => {
  const result = buildWorkspace(snapshot);
  assert.equal(result.analyses.length, 1);
  assert.deepEqual(result.analyses[0].verifiedMatches.map(({ name }) => name), ["Git"]);
  assert.deepEqual(result.analyses[0].reportedMatches.map(({ name }) => name), ["Python"]);
  assert.deepEqual(result.analyses[0].missing, [requirements[2]]);
  assert.deepEqual(result.skills, skills);
});

test("removing a self-report keeps verified evidence and changes only the reported match", () => {
  const [result] = buildWorkspace({ ...snapshot, skills: [] }).analyses;
  assert.deepEqual(result.verifiedMatches.map(({ name }) => name), ["Git"]);
  assert.deepEqual(result.reportedMatches, []);
  assert.deepEqual(result.missing.map(({ name }) => name), ["Python", "SQL"]);
});

test("a missing catalog or absent preferences yields no comparison", () => {
  assert.deepEqual(buildWorkspace({ ...snapshot, roles: [] }).analyses, []);
  assert.deepEqual(buildWorkspace({ ...snapshot, roleCodes: [] }).analyses, []);
});
