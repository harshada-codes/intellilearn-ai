import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import console from "node:console";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const origin = "http://127.0.0.1:3000";
const { fetch } = globalThis;
const gateway = "http://127.0.0.1:54321";
const studentPage = "/account/student/placements";
const adminPage = "/account/placement-officer/placements";
const studentApi = "/api/placements";
const adminApi = studentApi + "/manage";
assert.equal(process.env.INTELLILEARN_APP_ORIGIN, origin);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, gateway);
const operator = createClient(gateway, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const users = [];
const applicationUrl = "https://example.test/fr13/" + randomUUID();
const cli = fileURLToPath(new URL("../../node_modules/supabase/dist/supabase.js", import.meta.url));

function sql(statement) {
  const result = spawnSync(process.execPath, [cli, "db", "query", statement], {
    encoding: "utf8", env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1" },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

async function account(role) {
  const credentials = { email: "fr13-" + randomUUID() + "@example.test", password: randomUUID() };
  const { error, data } = await operator.auth.admin.createUser({ ...credentials, email_confirm: true });
  assert.equal(error, null);
  const id = data.user.id;
  assert.match(id, /^[a-f0-9-]{36}$/i);
  users.push(id);
  sql(`with profile as (
    insert into public.profiles (id, full_name, account_status) values ('${id}', 'FR-13 test fixture', 'active')
    returning id
  )
  insert into public.user_roles (user_id, role_code) select id, '${role}' from profile;`);
  if (role === "recruiter") {
    sql(`insert into intellilearn_accounts.onboarding (user_id, email, full_name, requested_role, organization, setup_at)
      values ('${id}', '${credentials.email}', 'FR-13 fixture', 'recruiter', 'Verified fixture employer', now());`);
  }
  const jar = new Map();
  const client = createServerClient(gateway, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: { name: "intellilearn-auth" },
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (changes) => changes.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  assert.equal((await client.auth.signInWithPassword(credentials)).error, null);
  return { id, client, cookies: jar, cookie: [...jar].map(([name, value]) => name + "=" + value).join("; ") };
}

async function request(path, actor, expected, body, requestOrigin = origin) {
  const headers = actor ? { cookie: actor.cookie } : {};
  if (body) Object.assign(headers, { origin: requestOrigin, "content-type": "application/json" });
  const response = await fetch(origin + path, {
    method: body ? "PUT" : "GET", headers, body: body ? JSON.stringify(body) : undefined, redirect: "manual",
  });
  if (path.startsWith("/api/")) {
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const payload = await response.json();
    assert.equal(response.status, expected, JSON.stringify(payload.error ?? {}));
    return payload.data ?? payload.error;
  }
  assert.equal(response.status, expected);
  const html = await response.text();
  if (path === "/account/student") return html;
  return html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0].replaceAll("<!-- -->", "") ?? "";
}

const fixture = {
  action: "save", title: "FR-13 temporary fixture", location: "Fixture city",
  academic_eligibility: "Minimum 7 out of 10 CGPA on the published scale.", branch_names: "", branch_codes: "",
  graduation_batches: "", min_cgpa: "7", cgpa_scale: "10", criteria_complete: true,
  required_skills: "Python | Java,SQL", role_codes: "15-1252.00",
  deadline: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
  application_state: "accepting", application_url: applicationUrl, source_url: applicationUrl + "/source",
  compensation: "Test-only salary", compensation_source_url: applicationUrl + "/salary",
};

try {
  await request(studentApi, null, 401);
  await request(adminApi, null, 401);
  const student = await account("student");
  const other = await account("student");
  const officer = await account("placement_officer");
  const recruiter = await account("recruiter");
  const peer = await account("recruiter");
  sql(`insert into public.student_profiles (user_id, enrollment_number, skills, interests)
    values ('${student.id}', 'FR13-${student.id}', array['Python'], array['Software development']);`);
  const official = await request(studentApi, student, 200);
  assert.ok(official.some(({ company }) => company === "Amazon"));
  assert.ok(official.some(({ company, compensation }) => company === "Secfix" && compensation));
  await request(adminApi, student, 403);
  await request(studentApi, recruiter, 403);
  await request(adminPage, recruiter, 307);
  assert.ok((await student.client.rpc("placement_opportunities", {
    p_actor: student.id, p_session: randomUUID(), p_action: "student", p_input: null,
  })).error);
  await request(adminApi, recruiter, 400, { ...fixture, company: "Other company" });
  await request(adminApi, recruiter, 400, { ...fixture, deadline: "2026-02-30" });
  await request(adminApi, recruiter, 400, { ...fixture, application_url: "javascript:invalid" });
  await request(adminApi, recruiter, 400, { ...fixture, compensation_source_url: "" });

  const draft = await request(adminApi, recruiter, 200, fixture);
  assert.equal(draft.status, "draft");
  assert.equal(draft.company, "Verified fixture employer");
  const find = (rows) => rows.find(({ id }) => id === draft.id);
  const action = (row, action, fields = {}) => ({ id: row.id, revision: row.revision, action, ...fields });
  const verify = { source_confirmed: true, compensation_confirmed: true };
  assert.equal(find((await request(adminApi, peer, 200)).listings), undefined);
  assert.equal(find(await request(studentApi, student, 200)), undefined);
  await request(studentApi, student, 404, { id: draft.id, bookmarked: true });
  await request(adminApi, peer, 404, action(draft, "submit"));
  await request(adminApi, recruiter, 403, action(draft, "verify", verify));
  await request(adminApi, officer, 409, action(draft, "publish"));
  await request(adminApi, officer, 409, action(draft, "verify", verify));

  const submitted = await request(adminApi, recruiter, 200, action(draft, "submit"));
  assert.equal(submitted.status, "submitted");
  await request(adminApi, officer, 409, action(submitted, "verify", { ...verify, compensation_confirmed: false }));
  const reviewed = await request(adminApi, officer, 200, action(submitted, "verify", verify));
  assert.equal(reviewed.status, "verified");
  assert.equal(find(await request(studentApi, student, 200)), undefined);
  await request(adminApi, recruiter, 403, action(reviewed, "publish"));
  const published = await request(adminApi, officer, 200, action(reviewed, "publish"));
  assert.equal(published.status, "published");
  await request(adminApi, officer, 409, action(reviewed, "publish"));

  const filtered = studentPage + "?q=Fixture+city&eligibility=undetermined&status=accepting";
  const html = await request(filtered, student, 200);
  for (const label of [fixture.title, "Eligibility undetermined", "released CGPA", "Python (self-reported)", "SQL",
    "Preparation priorities", "Test-only salary", applicationUrl]) assert.ok(html.includes(label), label);
  assert.doesNotMatch(await request(studentPage + "?q=Fixture+city&eligibility=eligible", student, 200), /FR-13 temporary fixture/);

  assert.match(await request("/account/student", student, 200), /Explore graduate jobs and campus placements/);
  assert.match(await request(adminPage, officer, 200), /Manage Placements/);
  assert.match(await request("/account/recruiter/placements", recruiter, 200), /Recruiter Placements/);
  assert.doesNotMatch(await request(filtered + "&bookmarked=1", student, 200), /FR-13 temporary fixture/);
  await request(studentApi, student, 200, { id: draft.id, bookmarked: true });
  assert.match(await request(filtered + "&bookmarked=1", student, 200), /FR-13 temporary fixture/);

  assert.equal(find(await request(studentApi, other, 200)).bookmarked, false);
  assert.equal(find(await request(studentApi, student, 200)).bookmarked, true);
  const withdrawn = await request(adminApi, officer, 200, action(published, "withdraw"));
  assert.equal(withdrawn.status, "withdrawn");
  assert.deepEqual(find(await request(studentApi, student, 200)),
    { id: draft.id, title: "Unavailable placement", verified_at: null, bookmarked: true });
  assert.equal(find(await request(studentApi, other, 200)), undefined);
  await request(studentApi, student, 200, { id: draft.id, bookmarked: false });
  assert.equal(find(await request(studentApi, student, 200)), undefined);
  console.info("FR-13 review, publication, matching, filters, private bookmark and withdrawal passed on port 3000.");
} finally {
  try {
    sql(`with selected as (select id from intellilearn_placements.opportunities where application_url = '${applicationUrl}'),
      removed as (delete from intellilearn_placements.events where opportunity_id in (select id from selected))
      delete from intellilearn_placements.opportunities where id in (select id from selected);`);
  } finally {
    if (users.length) {
      const ids = users.map((id) => "'" + id + "'").join(",");
      sql(`delete from intellilearn_accounts.onboarding where user_id in (${ids});`);
      sql(`delete from public.student_profiles where user_id in (${ids});`);
      const cleanup = await Promise.all(users.map((id) => operator.auth.admin.deleteUser(id)));
      for (const { error } of cleanup) assert.equal(error, null);
    }
  }
}
