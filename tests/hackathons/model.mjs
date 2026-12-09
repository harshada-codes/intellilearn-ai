import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier.endsWith("/model") ? specifier + ".ts" : specifier, context);
  },
});
const { registrationStatus, rankOpportunities } = await import("../../src/features/hackathons/model.ts");
hook.deregister();

const now = Date.parse("2026-12-09T10:00:00Z");
const opportunity = {
  id: "fixture", name: "Fixture opportunity", domain: "Education", verified_at: "2026-12-09T08:00:00Z",
  opens_at: "2026-12-09T10:00:00Z", deadline: "2027-01-18T16:00:00-06:00",
  topics: ["Python", "Data science", "EdTech"], role_codes: ["fixture-role"], closed_early: false,
};

test("registration status uses precise offsets, the reviewed window and early closure", () => {
  assert.equal(registrationStatus(opportunity, now - 1), "upcoming");
  assert.equal(registrationStatus(opportunity, now), "open");
  assert.equal(registrationStatus(opportunity, Date.parse(opportunity.deadline)), "closed");
  assert.equal(registrationStatus({ ...opportunity, closed_early: true }, now), "closed");
  assert.equal(registrationStatus({ ...opportunity, verified_at: null }, now), "unverified");
  assert.equal(registrationStatus({ ...opportunity, deadline: null }, now), "unverified");
  assert.equal(registrationStatus({ ...opportunity, opens_at: null }, now), "open");
});

test("matches reuse preferred roles, interests, goals and verified skill precedence", () => {
  const profile = {
    records: {
      skills: ["Python", "EdTech", "Unrelated"], roleCodes: ["fixture-role"], revision: 1,
      competencies: [{ name: "Python", code: "python" }],
      roles: [{ code: "fixture-role", name: "Fixture Role", requirements: [] }],
    },
    interests: [" DATA SCIENCE "], goal: "Build tools for education.",
  };
  const ranked = rankOpportunities([
    { ...opportunity, id: "generic", name: "Earlier listing", domain: "Games", topics: [], role_codes: [] },
    { ...opportunity, id: "closed", closed_early: true },
    opportunity,
  ], profile, now);
  assert.deepEqual(ranked.map(({ opportunity }) => opportunity.id), ["fixture", "generic", "closed"]);
  assert.match(ranked[0].reasons.join(" "), /Fixture Role.*DATA SCIENCE.*verified skills \(Python\).*reported \(EdTech\).*education/i);
  assert.deepEqual(ranked[1].reasons, []);
  assert.deepEqual(ranked[2].reasons, []);
  assert.deepEqual(rankOpportunities([opportunity], undefined, now)[0].reasons, []);
});
