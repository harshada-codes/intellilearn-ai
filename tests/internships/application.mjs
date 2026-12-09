import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import console from "node:console";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { withLocalBrowser } from "../support/browser.mjs";

const origin = "http://127.0.0.1:3000";
const { fetch } = globalThis;
const gateway = "http://127.0.0.1:54321";
const studentPage = "/account/student/internships";
const adminPage = "/account/administrator/internships";
const studentApi = "/api/internships";
const adminApi = studentApi + "/manage";
assert.equal(process.env.INTELLILEARN_APP_ORIGIN, origin);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, gateway);
const operator = createClient(gateway, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const users = [];
const applicationUrl = "https://example.test/fr12/" + randomUUID();
const cli = fileURLToPath(new URL("../../node_modules/supabase/dist/supabase.js", import.meta.url));

function sql(statement) {
  const result = spawnSync(process.execPath, [cli, "db", "query", statement], {
    encoding: "utf8", env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1" },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

async function account(role) {
  const credentials = { email: "fr12-" + randomUUID() + "@example.test", password: randomUUID() };
  const { error, data } = await operator.auth.admin.createUser({ ...credentials, email_confirm: true });
  assert.equal(error, null);
  const id = data.user.id;
  assert.match(id, /^[a-f0-9-]{36}$/i);
  users.push(id);
  sql(`with profile as (
    insert into public.profiles (id, full_name, account_status) values ('${id}', 'FR-12 test fixture', 'active')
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
  return html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0].replaceAll("<!-- -->", "") ?? "";
}

const fixture = {
  title: "FR-12 temporary fixture", company: "Fixture employer", domain: "Fixture domain", mode: "in_person",
  location: "Fixture city", duration: "2 months", eligibility: "Students in the test fixture",
  required_skills: "Python,SQL", topics: "Data science", role_codes: "15-2051.00",
  deadline: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
  application_state: "accepting", application_url: applicationUrl, source_url: applicationUrl + "/source",
  stipend: "Test stipend", stipend_source_url: applicationUrl + "/stipend", verified: false, stipend_verified: false,
};

try {
  await request(studentApi, null, 401);
  await request(adminApi, null, 401);
  const student = await account("student");
  const peer = await account("student");
  const admin = await account("administrator");
  sql(`insert into public.student_profiles (user_id, enrollment_number, skills, interests)
    values ('${student.id}', 'FR12-${student.id}', array['Python'], array['Data science']);`);
  const initial = await request(studentApi, student, 200);
  assert.ok(initial.some(({ title }) => title === "Emerging Technologies Internship"));
  assert.ok(initial.some(({ title }) => title === "Winter Internship 2026"));
  await request(adminApi, student, 403, fixture);
  await request(adminApi, admin, 403, fixture, "http://127.0.0.1:1");
  await request(studentApi, admin, 403);
  await request(adminPage, student, 307);
  assert.ok((await student.client.rpc("internship_opportunities", {
    p_actor: student.id, p_session: randomUUID(), p_action: "student", p_input: null,
  })).error);
  await request(adminApi, admin, 400, { ...fixture, deadline: "2026-02-30" });
  await request(adminApi, admin, 400, { ...fixture, application_url: "javascript:alert(1)" });
  await request(adminApi, admin, 400, { ...fixture, verified: true });

  const draft = await request(adminApi, admin, 200, fixture);
  const find = (rows) => rows.find(({ id }) => id === draft.id);
  assert.equal(find(await request(studentApi, student, 200)), undefined);
  await request(studentApi, student, 404, { id: draft.id, bookmarked: true });

  const publish = { ...fixture, id: draft.id, revision: draft.revision, verified: true, stipend_verified: true };
  await request(adminApi, admin, 200, publish);
  await request(adminApi, admin, 409, publish);
  const filtered = studentPage + "?domain=Fixture+domain&mode=in_person&status=accepting";
  const html = await request(filtered, student, 200);
  for (const value of ["Fixture employer", "Fixture city", "2 months", "Test stipend", "Related career paths: Data Scientists",
    "Shared interests: Data science", "Python (self-reported)", "Missing from your profile</dt><dd>SQL", "Preparation priorities",
    "Build the skills missing from your profile: SQL", applicationUrl]) assert.ok(html.includes(value), value);
  assert.doesNotMatch(await request(filtered + "&bookmarked=1", student, 200), /FR-12 temporary fixture/);
  assert.doesNotMatch(await request(studentPage + "?domain=Fixture+domain&mode=remote", student, 200), /FR-12 temporary fixture/);

  await withLocalBrowser(async ({ command, evaluate, useSession, waitFor, waitText }) => {
    const card = `[...document.querySelectorAll('main h2')].find(e => e.textContent === '${fixture.title}')?.parentElement`;
    await useSession(student);
    await command("Page.navigate", { url: origin + "/account/student" });
    await waitText("main", "Find internships and plan your preparation");
    await command("Page.navigate", { url: origin + filtered });
    await waitText("main", fixture.title);
    await waitFor(async () => {
      await evaluate(`(${card})?.querySelector('button[aria-label="Bookmark ${fixture.title}"]')?.click()`);
      return evaluate(`Boolean((${card})?.querySelector('button[aria-label="Remove bookmark for ${fixture.title}"]'))`);
    }, "the saved bookmark");
    await command("Page.navigate", { url: origin + filtered + "&bookmarked=1" });
    await waitFor(() => evaluate(`Boolean(location.search.includes('bookmarked=1') &&
      (${card})?.querySelector('button[aria-label="Remove bookmark for ${fixture.title}"]'))`), "the persisted bookmark");
    assert.equal(find(await request(studentApi, peer, 200)).bookmarked, false);
    await request(studentApi, peer, 200, { id: draft.id, bookmarked: false });
    assert.equal(find(await request(studentApi, student, 200)).bookmarked, true);

    await useSession(admin);
    await command("Page.navigate", { url: origin + adminPage });
    await waitText("h1", "Manage Internships");
    await evaluate(`(${card})?.querySelector('summary')?.click()`);
    await waitFor(async () => {
      if (await evaluate(`(${card})?.textContent.includes('Unverified')`)) return true;
      await evaluate(`[...(${card})?.querySelectorAll('button') ?? []]
        .find(button => button.textContent === 'Withdraw verification')?.click()`);
      return false;
    }, "the withdrawn internship");
  }, { origin, workdir: ".next" });

  const withdrawn = find(await request(adminApi, admin, 200));
  assert.equal(withdrawn.verified_at, null);
  assert.equal(find(await request(studentApi, peer, 200)), undefined);
  assert.deepEqual(find(await request(studentApi, student, 200)),
    { id: draft.id, title: fixture.title, verified_at: null, bookmarked: true });
  const bookmarked = await request(studentPage + "?bookmarked=1&status=withdrawn", student, 200);
  assert.match(bookmarked, /FR-12 temporary fixture[\s\S]*Verification was withdrawn[\s\S]*Remove bookmark/);
  assert.ok(!bookmarked.includes(applicationUrl));
  await request(studentApi, student, 200, { id: draft.id, bookmarked: false });
  assert.equal(find(await request(studentApi, student, 200)), undefined);

  const expired = { ...publish, revision: withdrawn.revision, deadline: "2025-01-01",
    stipend: "", stipend_source_url: "", stipend_verified: false };
  await request(adminApi, admin, 200, expired);
  const expiredHtml = await request(studentPage + "?domain=Fixture+domain&status=closed", student, 200);
  assert.match(expiredHtml, /FR-12 temporary fixture[\s\S]*Closed/);
  assert.doesNotMatch(expiredHtml, /Official application|Test stipend/);
  console.info("FR-12 catalog, profile matching, filters, stipend verification, authorization and bookmark lifecycle passed on port 3000.");
} finally {
  try {
    sql(`delete from intellilearn_internships.opportunities where application_url = '${applicationUrl}';`);
  } finally {
    if (users.length) {
      sql(`delete from public.student_profiles where user_id in (${users.map((id) => "'" + id + "'").join(",")});`);
      const cleanup = await Promise.all(users.map((id) => operator.auth.admin.deleteUser(id)));
      for (const { error } of cleanup) assert.equal(error, null);
    }
  }
}
