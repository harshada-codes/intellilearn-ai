
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { setTimeout } from "node:timers/promises";
import { URL } from "node:url";
import { test } from "node:test";
import { account, api, client, codeFor, origin, publishableKey, secret, sql } from "./fixtures.mjs";

const { fetch } = globalThis;

class Browser {
  cookies = new Map();

  async request(path, body, requestOrigin = origin) {
    const headers = { Cookie: [...this.cookies].map(([key, value]) => key + "=" + value).join("; ") };
    if (body !== undefined) {
      headers.Origin = requestOrigin;
      headers["Content-Type"] = "application/json";
    }
    const response = await fetch(origin + path, {
      headers, redirect: "manual",
      ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(";");
      const split = pair.indexOf("=");
      const name = pair.slice(0, split);
      if (/;\s*max-age=0(?:;|$)/i.test(cookie)) this.cookies.delete(name);
      else this.cookies.set(name, pair.slice(split + 1));
    }
    return response;
  }

  async operation(name, body, status = 200, requestOrigin) {
    const response = await this.request("/api/auth/" + name, body, requestOrigin);
    const value = await response.json();
    assert.equal(response.status, status, JSON.stringify(value.error));
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    return { value, response };
  }
}

async function confirmEmail(browser, identity) {
  const code = await codeFor(identity.email, "Verify your IntelliLearn AI email");
  const result = await browser.operation("verify", {
    email: identity.email, code, password: identity.password, confirmPassword: identity.password,
  });
  assert.equal(result.value.data.redirect, "/auth/login?done=setup");
  assert.equal(browser.cookies.size, 0);
}

async function login(browser, identity, destination) {
  const { value, response } = await browser.operation("login", identity);
  assert.equal(value.data.redirect, destination);
  const cookies = response.headers.getSetCookie();
  assert.ok(cookies.length);
  assert.ok(cookies.every((cookie) => /;\s*httponly/i.test(cookie) && /;\s*samesite=lax/i.test(cookie)));
  return response;
}

async function redirectTo(browser, path, location) {
  const response = await browser.request(path);
  assert.equal(response.status, 307);
  assert.equal(new URL(response.headers.get("location"), origin).pathname, location);
}

async function rawSession(identity) {
  const supabase = client();
  const result = await supabase.auth.signInWithPassword(identity);
  assert.equal(result.error?.code, undefined);
  return { supabase, token: result.data.session.access_token, expiresAt: result.data.session.expires_at };
}

function bootstrap(identity) {
  return spawnSync(process.execPath, ["scripts/bootstrap-admin.mjs", identity.email, "Fixture Administrator"], {
    encoding: "utf8", timeout: 30_000,
  });
}

test("FR-01 through Next.js, local GoTrue, Mailpit and PostgreSQL", { timeout: 300_000 }, async (t) => {
  const browser = new Browser();
  const admin = new Browser();
  const student = new Browser();
  const recruiter = new Browser();
  const teacher = new Browser();
  const placement = new Browser();
  const adminAccount = account("admin");
  const studentAccount = account("student");
  const recruiterAccount = account("recruiter");
  const teacherAccount = account("teacher");
  const placementAccount = account("placement");
  const server = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", new URL(origin).port,
  ], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.resume();
  server.stderr.resume();
  t.after(() => {
    if (server.exitCode === null) spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { windowsHide: true });
  });

  await t.test("local application and public authentication screens respond", async () => {
    let ready = false;
    for (let attempt = 0; attempt < 60 && server.exitCode === null; attempt++) {
      try { ready = (await fetch(origin)).ok; } catch { /* The dev server is starting. */ }
      if (ready) break;
      await setTimeout(500);
    }
    assert.ok(ready, "Local Next.js application did not start");
    assert.equal(sql("select count(*) from auth.users;"), "0");
    for (const screen of ["login", "register", "register-student", "register-recruiter", "verify", "forgot-password", "reset-password"]) {
      const response = await browser.request("/auth/" + screen);
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.match(html, /<h1/);
      assert.ok(!html.includes(secret));
      if (screen === "login") {
        const scripts = [...html.matchAll(/<script[^>]+src="(\/_next\/[^"]+)"/g)];
        assert.ok(scripts.length > 0);
        for (const [, path] of scripts) {
          const script = await browser.request(path);
          assert.ok(script.ok);
          assert.ok(!(await script.text()).includes(secret));
        }
      }
    }
  });

  await t.test("input, invalid login, cross-origin and fixed redirects", async () => {
    await browser.operation("login", { email: "invalid", password: "invalid" }, 400);
    await browser.operation("login", account("unknown"), 401);
    await browser.operation("signup", { ...studentAccount, name: "Fixture", role: "administrator" }, 400);
    await browser.operation("signup", { ...recruiterAccount, name: "Fixture", role: "recruiter" }, 400);
    await browser.operation("login", studentAccount, 403, "https://example.test");
    await redirectTo(browser, "/account/administrator?next=https://example.test", "/auth/login");
    await browser.operation("accounts", undefined, 401);
  });

  await t.test("account-level throttling returns a generic retry response", async () => {
    const email = account("throttle").email;
    for (let attempt = 0; attempt < 8; attempt++) await browser.operation("resend", { email });
    await browser.operation("resend", { email }, 429);
  });

  await t.test("trusted first Administrator bootstrap, confirmation and one-time guard", async () => {
    assert.equal(bootstrap(adminAccount).status, 0, "First bootstrap request failed");
    assert.equal(sql("select count(*) from public.user_roles where role_code='administrator';"), "0");
    await confirmEmail(browser, adminAccount);
    await login(admin, adminAccount, "/account/status");
    assert.equal(bootstrap(adminAccount).status, 0, "Activation failed");
    assert.notEqual(bootstrap(adminAccount).status, 0);
    await login(admin, adminAccount, "/account/administrator");
    assert.match(await (await admin.request("/account/administrator")).text(), /Manage accounts/);
  });

  let studentId;
  let recruiterId;
  await t.test("Student and Recruiter register and verify independently of approval", async () => {
    for (const [identity, role, jar] of [[studentAccount, "student", student], [recruiterAccount, "recruiter", recruiter]]) {
      const result = await browser.operation("signup", {
        email: identity.email, name: "Fixture " + role, role, next: "https://example.test",
        ...(role === "recruiter" ? { organization: "Fixture organization" } : {}),
      });
      assert.equal(result.value.data.redirect, "/auth/verify?sent=1");
      const list = (await admin.operation("accounts", undefined)).value.data.accounts;
      const candidate = list.find(({ email }) => email === identity.email);
      assert.ok(candidate?.id);
      assert.equal(candidate.verified, false);
      await admin.operation("approve", { target: candidate.id, verified: true }, 409);
      await browser.operation("resend", { email: identity.email });
      await confirmEmail(browser, identity);
      await login(jar, identity, "/account/status");
      await redirectTo(jar, "/account/student", "/account/status");
      assert.match(await (await jar.request("/account/status")).text(), /Pending approval/);
      assert.deepEqual((await jar.operation("status", undefined)).value.data, { status: "pending", role: null });
      const raw = await rawSession(identity);
      assert.deepEqual((await raw.supabase.from("profiles").select("id")).data, []);
      if (role === "student") studentId = candidate.id;
      else recruiterId = candidate.id;
    }
  });

  let approvalId;
  await t.test("approval is authorized, audited, atomic and idempotent", async () => {
    approvalId = randomUUID();
    await student.operation("approve", { target: studentId, verified: true }, 403);
    const request = { target: studentId, verified: true, requestId: approvalId };
    await admin.operation("approve", request);
    await admin.operation("approve", request);
    await admin.operation("approve", { ...request, target: recruiterId }, 409);
    assert.equal(sql("select count(*) from public.user_roles where user_id='" + recruiterId + "';"), "0");
    assert.equal(sql("select account_status from public.profiles where id='" + recruiterId + "';"), "pending");
    await admin.operation("approve", { target: recruiterId, verified: true });
    assert.equal(sql("select count(*) from intellilearn_accounts.audit_logs where action='account_approved';"), "2");
    await login(student, studentAccount, "/account/student");
    await login(recruiter, recruiterAccount, "/account/recruiter");
    await redirectTo(student, "/account/administrator", "/account/unauthorized");
    assert.match(await (await student.request("/account/unauthorized")).text(), /Access denied/);
  });

  await t.test("Teacher and Placement Officer provisioning and role redirects", async () => {
    await student.operation("provision", { email: teacherAccount.email, name: "Fixture", role: "teacher", verified: true }, 403);
    await admin.operation("provision", { email: teacherAccount.email, name: "Fixture", role: "administrator", verified: true }, 400);
    await admin.operation("provision", { email: studentAccount.email, name: "Fixture", role: "teacher", verified: true }, 409);
    for (const [identity, role, jar, slug] of [
      [teacherAccount, "teacher", teacher, "teacher"],
      [placementAccount, "placement_officer", placement, "placement-officer"],
    ]) {
      const request = { email: identity.email, name: "Fixture " + role, role, verified: true };
      await admin.operation("provision", request);
      await admin.operation("provision", request);
      await browser.operation("login", identity, 401);
      await confirmEmail(browser, identity);
      await login(jar, identity, "/account/" + slug);
      assert.equal((await jar.request("/account/" + slug)).status, 200);
    }
    assert.equal(sql("select count(*) from intellilearn_accounts.audit_logs where action='staff_provisioned';"), "2");
    assert.equal(sql("select count(*) from intellilearn_accounts.audit_logs where action='staff_activated';"), "2");
  });

  await t.test("unassigned, forged sessions and direct API escalations fail", async () => {
    const orphan = account("orphan");
    const operator = client(secret);
    const created = await operator.auth.admin.createUser({ ...orphan, email_confirm: true });
    assert.equal(created.error?.code, undefined);
    await login(new Browser(), orphan, "/account/status");
    const forged = new Browser();
    forged.cookies.set("intellilearn-auth", "forged");
    await forged.operation("status", undefined, 401);
    const { supabase } = await rawSession(studentAccount);
    await supabase.auth.updateUser({ data: { role: "administrator", account_status: "active" } });
    assert.equal((await supabase.auth.refreshSession()).error?.code, undefined);
    assert.ok((await supabase.rpc("auth_admin_accounts", {
      p_actor: studentId, p_session: randomUUID(), p_offset: 0,
    })).error);
    assert.ok((await supabase.from("user_roles").update({ role_code: "administrator" }).eq("user_id", studentId)).error);
    assert.ok((await operator.from("profiles").select("id")).error);
    assert.equal((await supabase.from("user_roles").select("role_code").single()).data.role_code, "student");
  });

  await t.test("suspension denies new and already issued sessions while retaining the role", async () => {
    const { supabase } = await rawSession(teacherAccount);
    assert.equal((await supabase.from("profiles").select("id")).data.length, 1);
    const accounts = (await admin.operation("accounts", undefined)).value.data.accounts;
    const target = accounts.find(({ email }) => email === teacherAccount.email).id;
    const adminId = accounts.find(({ email }) => email === adminAccount.email).id;
    await admin.operation("suspend", { target: adminId, confirmed: true }, 403);
    await student.operation("suspend", { target, confirmed: true }, 403);
    await admin.operation("suspend", { target, confirmed: true });
    assert.deepEqual((await supabase.from("profiles").select("id")).data, []);
    await redirectTo(teacher, "/account/teacher", "/account/status");
    await login(teacher, teacherAccount, "/account/status");
    assert.match(await (await teacher.request("/account/status")).text(), /Account suspended/);
    assert.equal(sql("select role_code from public.user_roles where user_id='" + target + "';"), "teacher");
  });

  await t.test("recovery code, invalid input, reset, old session revocation and logout", async () => {
    const raw = await rawSession(studentAccount);
    const requested = await browser.operation("recover", { email: studentAccount.email });
    const unknown = await browser.operation("recover", { email: account("absent").email });
    assert.deepEqual(requested.value, unknown.value);
    const newPassword = randomUUID();
    const code = await codeFor(studentAccount.email, "Reset your IntelliLearn AI password");
    await browser.operation("reset", { email: studentAccount.email, code, password: "too-short" }, 400);
    await browser.operation("reset", {
      email: studentAccount.email, code, password: newPassword, confirmPassword: newPassword,
    });
    await browser.operation("reset", {
      email: studentAccount.email, code, password: newPassword, confirmPassword: newPassword,
    }, 400);
    assert.deepEqual((await raw.supabase.from("profiles").select("id")).data, []);
    await student.operation("status", undefined, 401);
    await browser.operation("login", studentAccount, 401);
    studentAccount.password = newPassword;
    await login(student, studentAccount, "/account/student");
    const cookies = new Map(student.cookies);
    await student.operation("logout", {});
    const replay = new Browser();
    replay.cookies = cookies;
    await replay.operation("status", undefined, 401);
    await redirectTo(student, "/account/student", "/auth/login");
  });

  await t.test("genuine JWT expires, while Proxy refreshes the legitimate browser session", async () => {
    await login(placement, placementAccount, "/account/placement-officer");
    const { token, expiresAt } = await rawSession(placementAccount);
    const delay = expiresAt * 1000 - Date.now() + 1000;
    assert.ok(delay > 0 && delay < 125_000);
    await setTimeout(delay);
    const expired = await fetch(api + "/rest/v1/profiles?select=id", {
      headers: { apikey: publishableKey, Authorization: "Bearer " + token },
    });
    // PostgREST allows clock skew at the HTTP layer. Foundation RLS denies
    // the original token as soon as its signed expiry has passed.
    if (expired.status === 200) assert.deepEqual(await expired.json(), []);
    else assert.equal(expired.status, 401);
    const expiredIdentity = await fetch(api + "/auth/v1/user", {
      headers: { apikey: publishableKey, Authorization: "Bearer " + token },
    });
    assert.ok([401, 403].includes(expiredIdentity.status));
    const renewed = await placement.request("/account/placement-officer");
    assert.equal(renewed.status, 200);
    assert.ok(renewed.headers.getSetCookie().length, "Expected Proxy to persist a refreshed cookie");
    assert.match(renewed.headers.get("cache-control") ?? "", /no-store/);
  });

  await t.test("audit events and setup records remain private", async () => {
    assert.equal(sql("select count(*) from intellilearn_accounts.audit_logs;"), "8");
    assert.equal(sql("select count(*) from intellilearn_accounts.onboarding where setup_at is not null;"), "5");
    const publicResponse = await fetch(api + "/rest/v1/audit_logs", { headers: { apikey: publishableKey } });
    assert.equal(publicResponse.status, 404);
    assert.equal(sql("select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='intellilearn_accounts' and has_function_privilege('authenticated',p.oid,'EXECUTE');"), "0");
  });
});
