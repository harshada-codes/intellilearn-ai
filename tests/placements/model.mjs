import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(/\/(model|paths)$/.test(specifier) ? specifier + ".ts" : specifier, context);
  },
});
const { assessEligibility, rankPlacements } = await import("../../src/features/placements/model.ts");
hook.deregister();

const listing = {
  id: "fixture", title: "Graduate role", verified_at: "2026-12-09T08:00:00Z", bookmarked: false,
  criteria_complete: true, branch_codes: ["COMP"], graduation_batches: [], min_cgpa: 7, cgpa_scale: 10,
  required_skills: ["Python | Java", "SQL"], role_codes: ["dev"],
  application_state: "accepting", deadline_on: "2026-12-09", source_url: "https://example.test/job",
};

test("uses confirmed branch and same-scale CGPA and leaves missing evidence undetermined", () => {
  const academic = { branch: "COMP", cgpa: 7, cgpaScale: 10 };
  assert.equal(assessEligibility(listing, academic).eligibility, "eligible");
  assert.equal(assessEligibility(listing, { ...academic, branch: "IT" }).eligibility, "ineligible");
  assert.equal(assessEligibility(listing, { ...academic, cgpa: 6.99 }).eligibility, "ineligible");
  assert.equal(assessEligibility(listing, { ...academic, cgpaScale: 9 }).eligibility, "undetermined");
  assert.equal(assessEligibility({ ...listing, graduation_batches: [2026] }, academic).eligibility, "undetermined");
  assert.equal(assessEligibility({ ...listing, criteria_complete: false }, academic).eligibility, "undetermined");
  assert.equal(assessEligibility(listing).eligibility, "undetermined");
});

test("matches skill alternatives and keeps deadline status independent of eligibility", () => {
  const profile = {
    interests: [],
    records: {
      revision: 1, skills: ["Python"], roleCodes: ["dev"],
      competencies: [{ name: "Java" }],
      roles: [{ code: "dev", name: "Software Developers", requirements: [] }],
    },
  };
  const matches = rankPlacements([listing], Date.parse("2026-12-09T18:30:00Z"), undefined, profile);
  assert.equal(matches[0].application, "closed");
  assert.equal(matches[0].eligibility, "undetermined");
  assert.deepEqual(matches[0].matching, ["Java (verified)"]);
  assert.deepEqual(matches[0].missing, ["SQL"]);
  assert.match(matches[0].reasons.join(" "), /preferred career paths/);
});
