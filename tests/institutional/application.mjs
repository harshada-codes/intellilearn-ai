import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createServerClient } from "@supabase/ssr";
import { api, client, codeFor, publishableKey, secret, sql } from "../authentication/fixtures.mjs";
import { BrowserSession, bootstrapAdministrator, dayOffset, fixtureAccount, literal, localDate, login, rawSession, startApplication } from "./fixtures.mjs";
import { testBrowser } from "./browser.mjs";

const { fetch } = globalThis;
const adminPath = "/api/institution/admin/";
const adminPage = "/account/administrator/institution";
const mine = "/api/institution/me/assignments";
const teacherPage = "/account/teacher/allocations";
const verified = { verified: true, sourceReference: "Synthetic institutional source ID" };

function write(browser, path, body, status = 201, method = "POST") {
  return browser.json(adminPath + path, status, { method, body: { requestId: randomUUID(), ...body } });
}

async function items(browser, path) {
  return (await browser.json(adminPath + path, 200)).items;
}

async function row(browser, resource, id) {
  const found = (await items(browser, resource)).find((item) => item.id === id);
  assert.ok(found, resource + " record missing");
  return found;
}

function transition(browser, resource, item, action, status = 200, evidence = {}) {
  return write(browser, resource + "/" + item.id + "/" + action, { confirmed: true, expectedUpdatedAt: item.updatedAt, ...evidence }, status);
}

function changeCount() {
  return sql("select count(*) from intellilearn_accounts.audit_logs where details is not null;");
}

test("Institutional hierarchy through Next.js, Auth, RLS and PostgreSQL", { timeout: 300_000 }, async (t) => {
  await startApplication(t);
  const anonymous = new BrowserSession();
  const { credentials, browser: admin, id: administratorId } = await bootstrapAdministrator(
    async ({ credentials: account, browser, code }) => browser.json("/api/auth/verify", 200, {
      body: { ...account, code, confirmPassword: account.password },
    }),
  );
  await login(credentials, admin);

  const teacherA = await fixtureAccount("teacher A", "teacher");
  const teacherB = await fixtureAccount("teacher B", "teacher");
  const pending = await fixtureAccount("pending Teacher", "teacher", "pending");
  const unconfirmed = await fixtureAccount("unconfirmed Teacher", "teacher", "active", false);
  const suspended = await fixtureAccount("suspended Teacher", "teacher", "suspended");
  const student = await fixtureAccount("student", "student");
  const placement = await fixtureAccount("placement", "placement_officer");
  const recruiter = await fixtureAccount("recruiter", "recruiter");
  const unassigned = await fixtureAccount("unassigned", null);
  const teacherBrowser = await login(teacherA.credentials);
  const secondTeacher = await login(teacherB.credentials);
  const date = localDate();
  const createSession = (name, start, end, extra = {}) => ({
    ...verified, name, startsOn: dayOffset(date, start), endsOn: dayOffset(date, end), ...extra,
  });
  let branch, otherBranch, semester, otherSemester;
  let current, future, ended, division, otherDivision, futureDivision, subject, otherSubject, allocationA, allocationB;

  await t.test("Administrator routes, restrictive direct grants and role boundaries", async () => {
    assert.equal((await admin.request(adminPage)).status, 200);
    assert.match(await (await admin.request("/account/administrator")).text(), /Manage institution/);
    assert.match(await (await teacherBrowser.request("/account/teacher")).text(), /My allocations/);
    assert.equal((await anonymous.request(adminPage)).status, 307);
    await anonymous.json(adminPath + "branches", 401);
    await anonymous.json(mine, 401);
    await admin.json(mine, 403);
    for (const account of [student, placement, recruiter, pending, suspended, unassigned]) {
      const browser = await login(account.credentials);
      await browser.json(adminPath + "branches", 403);
      await browser.json(mine, 403);
      await write(browser, "sessions", createSession("Unauthorized", 0, 10), 403);
      assert.equal((await browser.request(adminPage)).status, 307);
    }
    await teacherBrowser.json(adminPath + "teacher-options", 403);
    await write(teacherBrowser, "sessions", createSession("Unauthorized", 0, 10), 403);
    assert.equal((await teacherBrowser.request(adminPage)).status, 307);
    assert.equal((await admin.request(teacherPage)).status, 307);

    const { scoped: studentApi } = await rawSession(student.credentials);
    assert.equal((await studentApi.auth.updateUser({ data: { role: "administrator", account_status: "active" } })).error, null);
    const forged = await login(student.credentials);
    await forged.json(adminPath + "sessions", 403);
    const { scoped: adminApi } = await rawSession(credentials);
    const payload = { p_actor: administratorId, p_session: randomUUID(), p_action: "session_created", p_request: randomUUID(), p_input: {} };
    for (const caller of [client(), adminApi, studentApi]) {
      assert.ok((await caller.rpc("institution_change", payload)).error);
      assert.ok((await caller.rpc("institution_teacher_options", { p_actor: administratorId, p_session: randomUUID(), p_search: "", p_offset: 0 })).error);
      assert.ok((await caller.from("academic_years").insert({ name: "Rejected", starts_on: date, ends_on: dayOffset(date, 1) })).error);
    }
    const denied = await client(secret).rpc("institution_change", payload);
    assert.equal(denied.error?.code, "42501");
    const direct = await fetch(api + "/rest/v1/audit_logs", { headers: { apikey: publishableKey } });
    assert.equal(direct.status, 404);
    assert.equal(changeCount(), "0");

    const branches = await items(admin, "branches");
    assert.deepEqual(branches.map(({ code }) => code), ["AIDS", "CIVIL", "COMP", "ENTC", "IT", "MECH"]);
    const semesters = await items(admin, "semesters");
    assert.deepEqual(semesters.map(({ yearLevel }) => yearLevel), ["FE", "FE", "SE", "SE", "TE", "TE", "BE", "BE"]);
    branch = branches.find(({ code }) => code === "COMP").id;
    otherBranch = branches.find(({ code }) => code === "IT").id;
    semester = semesters[0].id;
    otherSemester = semesters[1].id;
    assert.equal((await items(admin, "branches?q=comp")).length, 1);
    assert.equal((await items(admin, "semesters?q=TE")).length, 2);
    await write(admin, "branches", {}, 404);
    await write(admin, "semesters", {}, 404);
  });

  await t.test("Session validation, exact retry, overlap and date boundaries", async () => {
    const payload = createSession("Fixture current session", 0, 10, { requestId: randomUUID() });
    current = (await write(admin, "sessions", payload)).id;
    assert.equal((await write(admin, "sessions", payload)).id, current);
    assert.equal((await write(admin, "sessions", { ...payload, name: "Changed name" }, 409)).code, "request_conflict");
    assert.equal(changeCount(), "1");
    await write(admin, "sessions", createSession(payload.name, 100, 120), 409);
    assert.equal((await write(admin, "sessions", createSession("Inclusive overlap", 10, 20), 409)).code, "session_overlap");
    await write(admin, "sessions", createSession("Fixture ended", -10, -1), 409);
    await write(admin, "sessions", createSession("Reversed dates", 20, 11), 400);
    await write(admin, "sessions", { ...payload, requestId: randomUUID(), startsOn: "2026-02-30" }, 400);
    await write(admin, "sessions", { ...payload, requestId: randomUUID(), verified: false }, 400);
    await write(admin, "sessions", { ...payload, requestId: randomUUID(), sourceReference: "x".repeat(4100) }, 400);
    await write(admin, "sessions", { ...payload, requestId: randomUUID(), actorId: administratorId }, 400);
    await admin.json(adminPath + "sessions?offset=999999999", 400);
    await admin.json(adminPath + "sessions?status=current&status=ended", 400);
    await admin.json(adminPath + "sessions", 403, { body: payload, requestOrigin: "https://example.test" });

    const both = await Promise.all(["Fixture upcoming session", "Concurrent overlapping session"].map((name) =>
      new BrowserSessionWithCookies(admin).request(adminPath + "sessions", { body: { ...createSession(name, 11, 40), requestId: randomUUID() } }),
    ));
    assert.deepEqual(both.map(({ status }) => status).sort(), [201, 409]);
    future = (await both.find(({ status }) => status === 201).json()).data.id;
    assert.throws(() => sql("insert into public.academic_years(name, starts_on, ends_on) values (" +
      ["Database overlap constraint", dayOffset(date, 1), dayOffset(date, 2)].map(literal).join(",") + ");"), /academic_years_no_overlap/);
    const before = await row(admin, "sessions", future);
    const revised = createSession("Fixture corrected session", 11, 40, { expectedUpdatedAt: before.updatedAt });
    await write(admin, "sessions/" + future, revised, 200, "PATCH");
    assert.equal((await write(admin, "sessions/" + future, revised, 409, "PATCH")).code, "stale_record");
    ended = sql("insert into public.academic_years(name,starts_on,ends_on) values (" +
      ["Fixture existing historical session", dayOffset(date, -20), dayOffset(date, -1)].map(literal).join(",") + ") returning id;");
    assert.equal((await items(admin, "sessions?status=ended"))[0].id, ended);
    assert.equal((await items(admin, "sessions?status=current"))[0].id, current);
    assert.equal((await items(admin, "sessions?q=\\*")).length, 0);
  });

  await t.test("Division and subject validation, scoped duplicates, unused corrections and source references", async () => {
    const data = { ...verified, academicYearId: current, branchId: branch, semesterId: semester, label: "A" };
    division = (await write(admin, "divisions", data)).id;
    await write(admin, "divisions", data, 409);
    await write(admin, "divisions", { ...data, label: "C" }, 400);
    await write(admin, "divisions", { ...data, academicYearId: ended, label: "B" }, 409);
    futureDivision = (await write(admin, "divisions", { ...data, academicYearId: future })).id;
    otherDivision = (await write(admin, "divisions", { ...data, branchId: otherBranch })).id;
    const correction = (await write(admin, "divisions", { ...data, label: "B" })).id;
    const before = await row(admin, "divisions", correction);
    await write(admin, "divisions/" + correction, {
      ...data, branchId: otherBranch, label: "B", expectedUpdatedAt: before.updatedAt,
    }, 200, "PATCH");
    assert.equal((await row(admin, "divisions", correction)).branch.id, otherBranch);
    const referenced = await row(admin, "sessions", current);
    assert.equal(referenced.canCorrect, false);
    assert.equal((await write(admin, "sessions/" + current, createSession("Cannot rename", 0, 10, {
      expectedUpdatedAt: referenced.updatedAt,
    }), 409, "PATCH")).code, "referenced_record");

    const subjectData = { ...verified, branchId: branch, semesterId: semester, name: "Fixture subject", code: "CASE-TEST" };
    subject = (await write(admin, "subjects", subjectData)).id;
    await write(admin, "subjects", { ...subjectData, code: "case-test" }, 409);
    const scoped = (await write(admin, "subjects", { ...subjectData, branchId: otherBranch })).id;
    const newValues = { ...subjectData, code: "OTHER-A", semesterId: otherSemester };
    otherSubject = (await write(admin, "subjects", newValues)).id;
    const existing = await row(admin, "subjects", scoped);
    await write(admin, "subjects/" + scoped, { ...newValues, branchId: otherBranch, expectedUpdatedAt: existing.updatedAt }, 200, "PATCH");
    assert.equal((await row(admin, "subjects", scoped)).sourceReference, verified.sourceReference);
    assert.deepEqual((await items(admin, "subjects?q=case-test")).map(({ id }) => id), [subject]);
    assert.equal((await items(admin, "subjects?q=*")).length, 0);
  });

  await t.test("Teacher eligibility, multiple Teachers and concurrent idempotent allocation", async () => {
    const data = { ...verified, teacherId: teacherA.id, subjectId: subject, divisionId: division };
    const options = await items(admin, "teacher-options");
    assert.deepEqual(options.map(({ id }) => id).sort(), [teacherA.id, teacherB.id].sort());
    assert.ok(options.every((option) => Object.keys(option).sort().join() === "fullName,id"));
    for (const ineligible of [pending, student, unconfirmed, suspended]) {
      assert.equal((await write(admin, "assignments", { ...data, teacherId: ineligible.id }, 409)).code, "teacher_ineligible");
    }
    assert.equal((await write(admin, "assignments", { ...data, divisionId: otherDivision }, 409)).code, "allocation_mismatch");
    assert.equal((await write(admin, "assignments", { ...data, subjectId: otherSubject }, 409)).code, "allocation_mismatch");
    await write(admin, "assignments", { ...data, academicYearId: future }, 400);
    const requestId = randomUUID();
    const before = Number(changeCount());
    const same = await Promise.all([
      write(new BrowserSessionWithCookies(admin), "assignments", { ...data, requestId }),
      write(new BrowserSessionWithCookies(admin), "assignments", { ...data, requestId }),
    ]);
    assert.equal(same[0].id, same[1].id);
    assert.equal(Number(changeCount()), before + 1);
    allocationA = same[0].id;
    assert.equal((await write(admin, "assignments", data, 409)).code, "duplicate_record");
    allocationB = (await write(admin, "assignments", { ...data, teacherId: teacherB.id })).id;
    const draft = (await write(admin, "assignments", { ...data, divisionId: futureDivision })).id;
    const upcoming = await row(admin, "assignments", draft);
    assert.equal((await transition(admin, "assignments", upcoming, "activate", 409, verified)).code, "session_not_started");
    assert.equal(upcoming.session.id, future);
    const result = await row(admin, "assignments", allocationA);
    assert.equal(result.active, false);
    assert.equal(result.session.id, current);
    assert.equal(result.teacher.id, teacherA.id);
    assert.equal((await row(admin, "divisions", division)).canCorrect, false);
    assert.equal((await row(admin, "subjects", subject)).canCorrect, false);
    assert.equal((await teacherBrowser.json(mine, 200)).items.length, 0);
    assert.equal((await items(admin, "assignments?q=case-test")).length, 3);
  });

  await t.test("Activation, Teacher RLS, archival blockers and history", async (browserTest) => {
    await transition(admin, "assignments", await row(admin, "assignments", allocationA), "activate", 200, verified);
    await transition(admin, "assignments", await row(admin, "assignments", allocationB), "activate", 200, verified);
    const own = (await teacherBrowser.json(mine, 200)).items;
    assert.deepEqual(own.map(({ id }) => id), [allocationA]);
    assert.deepEqual((await secondTeacher.json(mine, 200)).items.map(({ id }) => id), [allocationB]);
    assert.equal(own[0].session.startsOn, date);
    assert.equal(Object.hasOwn(own[0], "sourceReference"), false);
    assert.equal(own[0].subject.code, "CASE-TEST");
    const { scoped } = await rawSession(teacherA.credentials);
    const visible = await scoped.from("teacher_assignments").select("id,divisions(id),subjects(id)");
    assert.equal(visible.error, null);
    assert.deepEqual(visible.data.map(({ id }) => id), [allocationA]);
    assert.equal(visible.data[0].divisions.id, division);
    assert.equal(visible.data[0].subjects.id, subject);
    assert.deepEqual((await scoped.from("divisions").select("id").eq("id", otherDivision)).data, []);
    assert.ok((await scoped.from("teacher_assignments").update({ active: false }).eq("id", allocationA)).error);

    const otpClient = client();
    assert.equal((await otpClient.auth.resetPasswordForEmail(teacherA.credentials.email)).error, null);
    const code = await codeFor(teacherA.credentials.email, "Reset your IntelliLearn AI password");
    const verification = await otpClient.auth.verifyOtp({ email: teacherA.credentials.email, token: code, type: "recovery" });
    assert.equal(verification.error, null);
    const otpSession = verification.data.session;
    assert.ok(otpSession);
    assert.deepEqual((await otpClient.from("teacher_assignments").select("id")).data, []);
    const otpBrowser = new BrowserSession();
    const ssr = createServerClient(api, publishableKey, {
      cookieOptions: { name: "intellilearn-auth" },
      cookies: { getAll: () => [], setAll: (cookies) => cookies.forEach(({ name, value }) => otpBrowser.cookies.set(name, value)) },
    });
    assert.equal((await ssr.auth.setSession(otpSession)).error, null);
    await otpBrowser.json(mine, 401);
    assert.equal((await otpClient.auth.signOut({ scope: "local" })).error, null);

    const revoked = new BrowserSessionWithCookies(secondTeacher);
    await secondTeacher.json("/api/auth/logout", 200, { body: {} });
    await revoked.json(mine, 401);

    const existingSubject = await row(admin, "subjects", subject);
    assert.equal((await transition(admin, "subjects", existingSubject, "archive", 409)).code, "subject_has_active_allocations");
    const allocation = await row(admin, "assignments", allocationA);
    await transition(admin, "assignments", allocation, "deactivate");
    assert.equal((await teacherBrowser.json(mine, 200)).items.length, 0);
    await transition(admin, "assignments", await row(admin, "assignments", allocationA), "activate", 200, verified);
    await testBrowser(browserTest, { admin, teacher: teacherBrowser, date });
    await transition(admin, "assignments", await row(admin, "assignments", allocationA), "deactivate");
    await transition(admin, "assignments", await row(admin, "assignments", allocationB), "deactivate");
    await transition(admin, "subjects", existingSubject, "archive");
    assert.equal((await items(admin, "subjects?status=archived")).some(({ id }) => id === subject), true);
    assert.equal((await transition(admin, "assignments", await row(admin, "assignments", allocationA), "activate", 409, verified)).code, "subject_archived");
    assert.equal((await write(admin, "assignments", { ...verified, teacherId: teacherB.id, subjectId: subject, divisionId: futureDivision }, 409)).code, "subject_archived");
    await write(admin, "subjects", { ...verified, code: "case-test", name: "Duplicate archived code", branchId: branch, semesterId: semester }, 409);
    const referenced = await row(admin, "divisions", division);
    assert.equal((await write(admin, "divisions/" + division, {
      ...verified, academicYearId: future, branchId: branch, semesterId: semester, label: "A", expectedUpdatedAt: referenced.updatedAt,
    }, 409, "PATCH")).code, "referenced_record");
    assert.equal(sql("select count(*) from public.teacher_assignments where subject_id=" + literal(subject) + ";"), "3");
    assert.equal((await admin.request(adminPath + "divisions/" + division, { method: "DELETE" })).status, 405);
  });

  await t.test("Audit rollback, same-session suspension and concurrent archive and activation", async () => {
    const requestId = randomUUID();
    sql("create function intellilearn_accounts.fixture_reject_audit() returns trigger language plpgsql as $$ begin raise exception 'Isolated test failure'; end $$;" +
      "create trigger fixture_reject_audit before insert on intellilearn_accounts.audit_logs for each row when (new.request_id=" +
      literal(requestId) + ") execute function intellilearn_accounts.fixture_reject_audit();");
    const data = { ...verified, branchId: branch, semesterId: semester, code: "FIXTURE-ROLLBACK", name: "Fixture rollback", requestId };
    const before = changeCount();
    try {
      await write(admin, "subjects", data, 503);
      assert.equal(changeCount(), before);
      assert.equal((await items(admin, "subjects?q=FIXTURE-ROLLBACK")).length, 0);
    } finally {
      sql("drop trigger fixture_reject_audit on intellilearn_accounts.audit_logs; drop function intellilearn_accounts.fixture_reject_audit();");
    }
    const rollbackSubject = (await write(admin, "subjects", data)).id;
    const successful = sql("select actor_id || ':' || target_id || ':' || (details #>> '{after,sourceReference}') from intellilearn_accounts.audit_logs where request_id=" + literal(requestId) + ";");
    assert.equal(successful, administratorId + ":" + rollbackSubject + ":" + verified.sourceReference);
    const assignment = { ...verified, teacherId: teacherA.id, subjectId: rollbackSubject, divisionId: division };
    const newAllocation = (await write(admin, "assignments", assignment)).id;
    const item = await row(admin, "assignments", newAllocation);
    const toArchive = await row(admin, "subjects", rollbackSubject);
    const race = await Promise.all([
      new BrowserSessionWithCookies(admin).request(adminPath + "subjects/" + rollbackSubject + "/archive", {
        body: { confirmed: true, expectedUpdatedAt: toArchive.updatedAt, requestId: randomUUID() },
      }),
      new BrowserSessionWithCookies(admin).request(adminPath + "assignments/" + newAllocation + "/activate", {
        body: { ...verified, confirmed: true, expectedUpdatedAt: item.updatedAt, requestId: randomUUID() },
      }),
    ]);
    assert.deepEqual(race.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(sql("select count(*) from public.teacher_assignments a join public.subjects s on s.id=a.subject_id where a.active and s.archived_at is not null;"), "0");

    const second = (await write(admin, "subjects", { ...data, requestId: randomUUID(), code: "FIXTURE-SUSPENSION" })).id;
    const allocated = (await write(admin, "assignments", { ...assignment, subjectId: second })).id;
    await transition(admin, "assignments", await row(admin, "assignments", allocated), "activate", 200, verified);
    const { token } = await rawSession(teacherA.credentials);
    const request = () => fetch(api + "/rest/v1/teacher_assignments?select=id", {
      headers: { apikey: publishableKey, Authorization: "Bearer " + token },
    });
    assert.ok((await (await request()).json()).some(({ id }) => id === allocated));
    const savedCookies = new Map(teacherBrowser.cookies);
    await admin.json("/api/auth/suspend", 200, { body: { target: teacherA.id, confirmed: true } });
    await new BrowserSessionWithCookies({ cookies: savedCookies }).json(mine, 403);
    assert.deepEqual(await (await request()).json(), []);
    assert.equal((await teacherBrowser.request(teacherPage)).status, 307);
    const active = await row(admin, "assignments", allocated);
    await transition(admin, "assignments", active, "deactivate");
    assert.equal((await transition(admin, "assignments", await row(admin, "assignments", allocated), "activate", 409, verified)).code, "teacher_ineligible");
    assert.equal(sql("select count(*) from intellilearn_accounts.audit_logs where action='administrator_bootstrapped' and target_id=" + literal(administratorId) + ";"), "1");
  });
});

class BrowserSessionWithCookies extends BrowserSession {
  constructor(browser) {
    super();
    this.cookies = new Map(browser.cookies);
  }
}
