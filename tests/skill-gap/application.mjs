import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import console from "node:console";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const origin = "http://127.0.0.1:3000";
const api = "http://127.0.0.1:54321";
const guidancePath = "/account/student/career-guidance";
const { fetch } = globalThis;
assert.equal(process.env.INTELLILEARN_APP_ORIGIN, origin);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
const operator = createClient(api, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const created = [];

function sql(statement) {
  const result = spawnSync("docker", ["exec", "-i", "supabase_db_intellilearn-ai", "psql",
    "-XqAt", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], { input: statement, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

async function account(role) {
  const credentials = { email: `fr08-${randomUUID()}@example.test`, password: randomUUID() };
  const { data, error } = await operator.auth.admin.createUser({ ...credentials, email_confirm: true });
  assert.equal(error, null);
  const id = data.user.id;
  assert.match(id, /^[a-f0-9-]{36}$/);
  created.push(id);
  sql(`insert into public.profiles (id, full_name, account_status) values ('${id}', 'FR-08 test fixture', 'active');
    insert into public.user_roles (user_id, role_code) values ('${id}', '${role}');`);
  const jar = new Map();
  const client = createServerClient(api, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: { name: "intellilearn-auth" },
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (changes) => changes.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  assert.equal((await client.auth.signInWithPassword(credentials)).error, null);
  return { id, client, cookie: () => [...jar].map(([name, value]) => name + "=" + value).join("; ") };
}

async function request(expected, actor, body, requestOrigin = origin) {
  const headers = actor ? { cookie: actor.cookie() } : {};
  if (body) Object.assign(headers, { origin: requestOrigin, "content-type": "application/json" });
  const response = await fetch(origin + "/api/skill-gap", {
    method: body ? "PUT" : "GET", headers, body: body ? JSON.stringify(body) : undefined,
  });
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  const payload = await response.json();
  assert.equal(response.status, expected, JSON.stringify(payload.error ?? {}));
  return payload.data ?? payload.error;
}

async function page(path, actor) {
  return fetch(origin + path, { headers: actor ? { cookie: actor.cookie() } : {}, redirect: "manual" });
}

async function guidance(actor) {
  const response = await page(guidancePath, actor);
  assert.equal(response.status, 200);
  const html = await response.text();
  return (html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0] ?? "").replaceAll("<!-- -->", "");
}

try {
  await request(401);
  const student = await account("student");
  const peer = await account("student");
  const teacher = await account("teacher");
  await request(403, teacher);
  sql(`insert into public.student_profiles (user_id, enrollment_number, skills, interests)
    values ('${student.id}', 'FR08-${student.id}', array['Prior academic skill'], array['Data science']);`);
  const initial = await request(200, student);
  assert.deepEqual(initial.skills, ["Prior academic skill"]);
  assert.deepEqual(initial.analyses, []);
  assert.equal(initial.revision, 0);
  const interestOnly = await guidance(student);
  assert.match(interestOnly, /<h2[^>]*>Data Scientists<\/h2>/);
  assert.match(interestOnly, /Your interests match the role or its benchmark skills \(Data science\)/);
  assert.doesNotMatch(interestOnly, /<h2[^>]*>Software Developers<\/h2>/);
  const empty = await guidance(peer);
  assert.match(empty, /No paths match your profile/);
  assert.doesNotMatch(empty, /Data science|Learning roadmap/);

  assert.ok((await student.client.rpc("skill_gap_student", { p_actor: student.id, p_session: randomUUID() })).error);
  sql(`insert into intellilearn_skills.student_competencies (user_id, skill_code, issuer, evidence_reference, verified_on)
    values ('${student.id}', 'git', 'Fixture issuer', 'Fixture evidence', current_date);`);
  const discovery = await guidance(student);
  assert.match(discovery, /<h2[^>]*>Software Developers<\/h2>/);
  assert.match(discovery, /Verified competencies in your profile match this benchmark/);
  assert.ok(discovery.indexOf(">Data Scientists</h2>") < discovery.indexOf(">Software Developers</h2>"));

  const input = { expectedRevision: 0, skills: ["Python"], roleCodes: ["15-1252.00", "15-2051.00"] };
  await request(403, student, input, "http://127.0.0.1:1");
  await request(400, student, { ...input, skills: ["Python", " python "] });
  await request(400, student, { ...input, competencies: ["git"] });
  assert.equal((await request(409, student, { ...input, roleCodes: ["unavailable"] })).code, "role_unavailable");
  const saved = await request(200, student, input);
  assert.equal(saved.revision, 1);
  const comparison = saved.analyses.find(({ code }) => code === "15-1252.00");
  assert.deepEqual(comparison.verifiedMatches.map(({ code }) => code), ["git"]);
  assert.deepEqual(comparison.reportedMatches.map(({ code }) => code), ["python"]);
  assert.deepEqual(comparison.missing.map(({ code }) => code), ["sql"]);
  assert.match(comparison.missing[0].resources[0].url, /^https:\/\/www\.postgresql\.org\//);
  assert.deepEqual(await request(200, student), saved);
  assert.equal((await request(409, student, input)).code, "stale_preference");
  assert.deepEqual((await request(200, peer)).competencies, []);
  assert.deepEqual((await request(200, peer)).skills, []);

  for (const path of ["/account/student", "/account/student/skill-gap"]) {
    const response = await page(path, student);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /Skill Gap Analysis/);
    if (path.endsWith("/skill-gap")) {
      assert.match(html, /Self-reported matches/);
      assert.match(html, /The SQL Language/);
    } else {
      assert.match(html, /Explore career paths and learning roadmaps/);
    }
  }
  const personalized = await guidance(student);
  assert.match(personalized, /You saved this role as a preference/);
  assert.match(personalized, /Self-reported skills in your profile match this benchmark/);
  assert.match(personalized, /Learn skills missing from your profile[\s\S]*The SQL Language[\s\S]*Practise and document self-reported skills[\s\S]*The Python Tutorial[\s\S]*Apply verified competencies in practice/);
  assert.match(personalized, /https:\/\/www\.postgresql\.org\/docs\/current\/tutorial-sql\.html/);
  assert.match(await guidance(peer), /No paths match your profile/);

  const redirect = await page("/account/student/skill-gap");
  assert.equal(redirect.status, 307);
  assert.equal(redirect.headers.get("location"), "/auth/login");
  for (const [actor, location] of [[undefined, "/auth/login"], [teacher, "/account/unauthorized"]]) {
    const response = await page(guidancePath, actor);
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), location);
  }
  const cleared = await request(200, student, { expectedRevision: 1, skills: [], roleCodes: [] });
  assert.deepEqual(cleared.analyses, []);
  assert.equal(cleared.competencies[0].code, "git");
  assert.equal(sql(`select skills[1] from public.student_profiles where user_id = '${student.id}';`), "Prior academic skill");
  sql(`update public.profiles set account_status = 'suspended' where id = '${student.id}';`);
  await request(403, student);
  assert.equal((await page(guidancePath, student)).status, 307);
  console.log("FR-08 and FR-09 signed-in comparisons, career roadmaps, ownership, validation, role checks, persistence, and dashboard render passed.");
} finally {
  const cleanup = await Promise.allSettled(created.map(async (id) => {
    sql(`delete from public.student_profiles where user_id = '${id}';`);
    assert.equal((await operator.auth.admin.deleteUser(id)).error, null);
  }));
  for (const result of cleanup) assert.equal(result.status, "fulfilled", result.reason);
}
