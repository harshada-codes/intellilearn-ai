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
const studentPage = "/account/student/hackathons";
const adminPage = "/account/administrator/hackathons";
const studentApi = "/api/hackathons";
const adminApi = studentApi + "/manage";
assert.equal(process.env.INTELLILEARN_APP_ORIGIN, origin);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, gateway);
const operator = createClient(gateway, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const users = [];
const registrationUrl = "https://example.test/fr11/" + randomUUID();
const cli = fileURLToPath(new URL("../../node_modules/supabase/dist/supabase.js", import.meta.url));

function sql(statement) {
  const result = spawnSync(process.execPath, [cli, "db", "query", statement], {
    encoding: "utf8", env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1" },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

async function account(role) {
  const credentials = { email: "fr11-" + randomUUID() + "@example.test", password: randomUUID() };
  const { error, data } = await operator.auth.admin.createUser({ ...credentials, email_confirm: true });
  assert.equal(error, null);
  const id = data.user.id;
  assert.match(id, /^[a-f0-9-]{36}$/i);
  users.push(id);
  sql(`with profile as (
    insert into public.profiles (id, full_name, account_status) values ('${id}', 'FR-11 test fixture', 'active')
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
  name: "FR-11 temporary fixture", organizer: "Fixture organizer", domain: "Fixture domain", mode: "in_person",
  eligibility: "Students in the test fixture", topics: "Python,Data science", role_codes: "15-2051.00",
  opens_at: "", deadline: new Date(Date.now() + 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z"),
  registration_url: registrationUrl, source_url: "https://example.test/fr11/source",
  verified: false, closed_early: false,
};

try {
  await request(studentApi, null, 401);
  await request(adminApi, null, 401);
  const student = await account("student");
  const peer = await account("student");
  const admin = await account("administrator");
  sql(`insert into public.student_profiles (user_id, enrollment_number, skills, interests, career_goals)
    values ('${student.id}', 'FR11-${student.id}', array['Python'], array['Data science'], 'Work in data science');`);
  await request(adminApi, student, 403, fixture);
  await request(studentApi, admin, 403);
  await request(adminPage, student, 307);
  assert.ok((await student.client.rpc("hackathon_opportunities", {
    p_actor: student.id, p_session: randomUUID(), p_action: "student", p_input: null,
  })).error);
  await request(adminApi, admin, 403, fixture, "http://127.0.0.1:1");
  await request(adminApi, admin, 400, { ...fixture, deadline: "2026-02-30T12:00Z", verified: true });
  await request(adminApi, admin, 400, { ...fixture, registration_url: "javascript:alert(1)" });
  const draft = await request(adminApi, admin, 200, fixture);
  assert.match(await request(adminPage, admin, 200), /FR-11 temporary fixture[\s\S]*Unverified/);
  const find = (rows) => rows.find(({ id }) => id === draft.id);
  assert.equal(find(await request(studentApi, student, 200)), undefined);
  await request(studentApi, student, 404, { id: draft.id, bookmarked: true });

  await request(adminApi, admin, 200, { ...fixture, id: draft.id, revision: draft.revision, verified: true });
  await request(adminApi, admin, 409, { ...fixture, id: draft.id, revision: draft.revision, verified: true });
  const filtered = studentPage + "?domain=Fixture+domain&mode=in_person&status=open";
  const html = await request(filtered, student, 200);
  assert.match(html, /FR-11 temporary fixture[\s\S]*Fixture organizer[\s\S]*Registration deadline[\s\S]*Why this is recommended/);
  assert.match(html, /Matches your interests \(Data science\)/);
  assert.match(html, /Builds on skills you reported \(Python\)/);
  assert.ok(html.includes(registrationUrl));
  assert.doesNotMatch(await request(filtered + "&bookmarked=1", student, 200), /FR-11 temporary fixture/);
  assert.doesNotMatch(await request(studentPage + "?domain=Fixture+domain&mode=online", student, 200), /FR-11 temporary fixture/);
  assert.doesNotMatch(await request(studentPage + "?domain=Fixture+domain&status=closed", student, 200), /FR-11 temporary fixture/);

  await withLocalBrowser(async ({ command, evaluate, useSession, waitFor, waitText }) => {
    const card = `[...document.querySelectorAll('main h2')].find(e => e.textContent === '${fixture.name}')?.parentElement`;
    await useSession(student);
    await command("Page.navigate", { url: origin + filtered });
    await waitText("main", fixture.name);
    await waitFor(async () => {
      await evaluate(`(${card})?.querySelector('button[aria-label="Bookmark ${fixture.name}"]')?.click()`);
      return evaluate(`Boolean((${card})?.querySelector('button[aria-label="Remove bookmark for ${fixture.name}"]'))`);
    }, "the saved bookmark");
    await command("Page.navigate", { url: origin + filtered + "&bookmarked=1" });
    await waitFor(() => evaluate(`Boolean(location.search.includes('bookmarked=1') &&
      (${card})?.querySelector('button[aria-label="Remove bookmark for ${fixture.name}"]'))`), "the persisted bookmark");
    await request(studentApi, student, 200, { id: draft.id, bookmarked: true });
    assert.equal(find(await request(studentApi, peer, 200)).bookmarked, false);
    await request(studentApi, peer, 200, { id: draft.id, bookmarked: false });
    assert.equal(find(await request(studentApi, student, 200)).bookmarked, true);

    await useSession(admin);
    await command("Page.navigate", { url: origin + adminPage });
    await waitText("h1", "Manage Hackathon Opportunities");
    await evaluate(`(${card})?.querySelector('summary')?.click()`);
    await waitFor(async () => {
      if (await evaluate(`(${card})?.textContent.includes('Unverified')`)) return true;
      await evaluate(`(${card})?.querySelector('button[type="submit"]')?.click()`);
      return false;
    }, "the withdrawn opportunity");
  }, { origin, workdir: ".next" });
  const withdrawn = find(await request(adminApi, admin, 200));
  assert.equal(withdrawn.verified_at, null);
  assert.equal(find(await request(studentApi, peer, 200)), undefined);
  assert.equal(find(await request(studentApi, student, 200)).registration_url, undefined);
  const bookmarked = await request(studentPage + "?bookmarked=1&status=unverified", student, 200);
  assert.match(bookmarked, /FR-11 temporary fixture[\s\S]*Unverified[\s\S]*Remove bookmark/);
  assert.ok(!bookmarked.includes(registrationUrl));
  await request(studentApi, student, 200, { id: draft.id, bookmarked: false });
  assert.equal(find(await request(studentApi, student, 200)), undefined);
  console.info("FR-11 authorization, source review, filters, recommendations and bookmark lifecycle passed on port 3000.");
} finally {
  try {
    sql(`delete from intellilearn_hackathons.opportunities where registration_url = '${registrationUrl}';`);
  } finally {
    if (users.length) {
      sql(`delete from public.student_profiles where user_id in (${users.map((id) => "'" + id + "'").join(",")});`);
      const cleanup = await Promise.all(users.map((id) => operator.auth.admin.deleteUser(id)));
      for (const { error } of cleanup) assert.equal(error, null);
    }
  }
}
