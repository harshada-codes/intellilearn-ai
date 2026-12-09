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
const studentPage = "/account/student/companies";
const adminPage = "/account/placement-officer/companies";
const studentApi = "/api/companies";
const adminApi = studentApi + "/manage";
assert.equal(process.env.INTELLILEARN_APP_ORIGIN, origin);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, gateway);
const operator = createClient(gateway, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const users = [];
const fixtureName = "FR-14 fixture " + randomUUID();
const cli = fileURLToPath(new URL("../../node_modules/supabase/dist/supabase.js", import.meta.url));

function sql(statement) {
  const result = spawnSync(process.execPath, [cli, "db", "query", statement], {
    encoding: "utf8", env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1" },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

async function account(role) {
  const credentials = { email: "fr14-" + randomUUID() + "@example.test", password: randomUUID() };
  const { error, data } = await operator.auth.admin.createUser({ ...credentials, email_confirm: true });
  assert.equal(error, null);
  const id = data.user.id;
  assert.match(id, /^[a-f0-9-]{36}$/i);
  users.push(id);
  sql(`with profile as (
    insert into public.profiles (id, full_name, account_status) values ('${id}', 'FR-14 test fixture', 'active')
    returning id
  )
  insert into public.user_roles (user_id, role_code) select id, '${role}' from profile;`);
  const jar = new Map();
  const client = createServerClient(gateway, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: { name: "intellilearn-auth" },
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (changes) => changes.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  assert.equal((await client.auth.signInWithPassword(credentials)).error, null);
  return { id, client, cookie: [...jar].map(([name, value]) => name + "=" + value).join("; ") };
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
  action: "save", name: fixtureName, domains: "FR-14 test domain",
  summary: "Test-only company overview.",
  website_url: "https://example.test/",
  careers_url: "https://example.test/careers",
  profile_source_url: "https://example.test/about",
  hiring_scope: "Test-only role", hiring_process: "Test-only sourced process.",
  hiring_source_url: "https://example.test/hiring",
  preparation: "Test-only interview suggestion.",
};

try {
  await request(studentApi, null, 401);
  await request(adminApi, null, 401);
  const student = await account("student");
  const other = await account("student");
  const officer = await account("placement_officer");
  const admin = await account("administrator");
  const recruiter = await account("recruiter");
  const teacher = await account("teacher");
  sql(`insert into public.student_profiles (user_id, enrollment_number, skills, interests)
    values ('${student.id}', 'FR14-${student.id}', array['Python'], array['Software development']);`);

  for (const actor of [student, recruiter, teacher]) await request(adminApi, actor, 403);
  for (const actor of [officer, admin, recruiter, teacher]) await request(studentApi, actor, 403);
  await request(adminPage, recruiter, 307);
  assert.match(await request(adminPage, officer, 200), /Manage Company Knowledge Base/);
  assert.match(await request("/account/administrator/companies", admin, 200), /Manage Company Knowledge Base/);
  assert.match(await request("/account/student", student, 200), /Explore companies and interview preparation/);

  const protectedResult = await student.client.rpc("company_knowledge", {
    p_actor: student.id, p_session: randomUUID(), p_action: "manage", p_input: null,
  });
  assert.ok(protectedResult.error);
  const official = await request(studentPage + "?q=Amazon&domain=Cloud+computing", student, 200);
  for (const label of ["Verified company information", "Official careers page", "online coding assessment",
    "Published required skills", "Published academic eligibility", "Software Dev Engineer I",
    "Interview practice suggestions", "From your profile", "self-reported skills"]) assert.ok(official.includes(label), label);
  assert.doesNotMatch(official, /Secfix/);
  const secfix = await request(studentPage + "?domain=Cybersecurity", student, 200);
  assert.match(secfix, /No official recruitment process has been verified/);
  assert.match(secfix, /Backend Engineer/);
  assert.doesNotMatch(secfix, /USD 20,000/);

  await request(adminApi, officer, 400, { ...fixture, hiring_source_url: "" });
  await request(adminApi, officer, 400, { ...fixture, careers_url: "javascript:invalid" });
  await request(adminApi, officer, 403, fixture, "https://example.test");
  const draft = await request(adminApi, officer, 200, fixture);
  assert.equal(draft.status, "draft");
  const find = (rows) => rows.find(({ id }) => id === draft.id);
  const command = (row, action, fields = {}) => ({ id: row.id, revision: row.revision, action, ...fields });
  assert.equal(find(await request(studentApi, student, 200)), undefined);
  await request(studentApi, student, 404, { id: draft.id, bookmarked: true });
  await request(adminApi, admin, 409, command(draft, "publish"));
  await request(adminApi, officer, 400, command(draft, "verify"));
  const verified = await request(adminApi, admin, 200, command(draft, "verify", { source_confirmed: true }));
  assert.equal(verified.status, "verified");
  assert.equal(find(await request(studentApi, student, 200)), undefined);
  await request(adminApi, officer, 409, command(draft, "publish"));
  const published = await request(adminApi, officer, 200, command(verified, "publish"));
  assert.equal(published.status, "published");
  assert.equal(find(await request(studentApi, student, 200)).bookmarked, false);
  const filtered = studentPage + "?q=" + encodeURIComponent(fixtureName) + "&domain=FR-14+test+domain";
  assert.match(await request(filtered, student, 200), /Test-only sourced process/);
  await request(studentApi, student, 200, { id: draft.id, bookmarked: true });
  await request(studentApi, student, 200, { id: draft.id, bookmarked: true });
  assert.equal(find(await request(studentApi, student, 200)).bookmarked, true);
  assert.equal(find(await request(studentApi, other, 200)).bookmarked, false);
  assert.match(await request(studentPage + "?bookmarked=1", student, 200), new RegExp(fixtureName));

  const withdrawn = await request(adminApi, admin, 200, command(published, "withdraw"));
  assert.equal(withdrawn.status, "withdrawn");
  assert.equal(find(await request(studentApi, other, 200)), undefined);
  const bookmark = find(await request(studentApi, student, 200));
  assert.deepEqual(bookmark, { id: draft.id, name: "Unavailable company", verified_at: null, bookmarked: true });
  const hidden = await request(studentPage + "?bookmarked=1", student, 200);
  assert.match(hidden, /Unavailable company/);
  assert.doesNotMatch(hidden, /example\.test\/hiring|Test-only sourced process/);
  await request(studentApi, student, 200, { id: draft.id, bookmarked: false });
  assert.equal(find(await request(studentApi, student, 200)), undefined);
  const edited = await request(adminApi, officer, 200, {
    ...fixture, ...command(withdrawn, "save"), hiring_scope: "", hiring_process: "", hiring_source_url: "",
  });
  assert.equal(edited.status, "draft");
  assert.equal(edited.hiring_scope, null);

  sql(`update public.profiles set account_status = 'suspended' where id = '${officer.id}';`);
  await request(adminApi, officer, 403);
} finally {
  try {
    sql(`do $cleanup$ begin
      delete from intellilearn_companies.bookmarks where company_id =
      (select id from intellilearn_companies.profiles where name = '${fixtureName}');
      delete from intellilearn_companies.events where company_id =
      (select id from intellilearn_companies.profiles where name = '${fixtureName}');
      delete from intellilearn_companies.profiles where name = '${fixtureName}';
      end; $cleanup$;`);
  } finally {
    if (users.length) {
      const ids = users.map((id) => "'" + id + "'").join(",");
      sql(`delete from public.student_profiles where user_id in (${ids});`);
      const cleanup = await Promise.all(users.map((id) => operator.auth.admin.deleteUser(id)));
      for (const { error } of cleanup) assert.equal(error, null);
    }
  }
}
console.log("FR-14 application checks passed on port 3000.");
