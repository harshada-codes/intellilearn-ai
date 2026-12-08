import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { origin, secret, sql } from "../authentication/fixtures.mjs";
import { verifyDashboardBrowser } from "../dashboards/browser.mjs";
import { withBrowser } from "../institutional/browser.mjs";
import { BrowserSession, dayOffset, fixtureAccount, literal, localDate, login, rawSession, startApplication } from "../institutional/fixtures.mjs";
import { verifyLearningApplication } from "../personalized-learning/application.mjs";
import { isolatePredictionTransport, verifyPredictionApplication } from "../predictions/application.mjs";
import { teacherWeakAreaUrl, verifyWeakAreaApplication } from "../weak-areas/application.mjs";
import { verifyTeacherAnalytics } from "./teacher-analytics.mjs";

const adminRole = "administrator";
const teacherRole = "teacher";
const studentRole = "student";
const namespace = "/api/academics/";
const evidence = { verified: true, sourceReference: "Isolated test source" };

function write(browser, role, action, body, status = /_(create|enter)$/.test(action) ? 201 : 200) {
  return browser.json(namespace + role + "/" + action, status, {
    body: role === studentRole ? body : { ...evidence, requestId: randomUUID(), ...body },
  });
}
async function list(browser, role, resource, scope) {
  const result = await browser.json(namespace + role + "/" + resource + (scope ? "?scope=" + scope : ""), 200);
  return result.items;
}
function insert(table, fields) {
  return sql("insert into public." + table + "(" + Object.keys(fields).join(",") + ") values (" +
    Object.values(fields).map(literal).join(",") + ") returning id;");
}
function change(browser, role, action, row, fields = {}, status = 200) {
  return write(browser, role, action, { target: row.id, expectedRevision: row.revision, ...fields }, status);
}

test("FR-02 academic profile through Next.js, Auth, PostgreSQL and PostgREST", { timeout: 360_000 }, async (t) => {
  const predictionTransport = await isolatePredictionTransport(t);
  const [admin, teacher, coTeacher, stranger, student, peer, placement, recruiter, pending, suspended, unassigned] = await Promise.all([
    fixtureAccount("Academic administrator", adminRole), fixtureAccount("Academic teacher", teacherRole),
    fixtureAccount("Academic co-teacher", teacherRole), fixtureAccount("Academic other teacher", teacherRole),
    fixtureAccount("Academic student", studentRole), fixtureAccount("Academic peer", studentRole),
    fixtureAccount("Academic placement", "placement_officer"), fixtureAccount("Academic recruiter", "recruiter"),
    fixtureAccount("Academic pending", studentRole, "pending"), fixtureAccount("Academic suspended", studentRole, "suspended"),
    fixtureAccount("Academic unassigned", undefined),
  ]);
  process.env.INTELLILEARN_TUTOR_ALLOWED_STUDENTS = student.id;
  process.env.INTELLILEARN_TUTOR_PROVIDER_TIER = "free-demo";
  process.env.INTELLILEARN_TUTOR_ACADEMIC_CONTEXT = "authorized-paid";
  process.env.GEMINI_API_KEY = " ";
  await startApplication(t);
  const sessions = [];
  for (const { credentials } of [admin, teacher, coTeacher, stranger, student, peer]) {
    sessions.push(await login(credentials));
  }
  const [adminBrowser, teacherBrowser, coBrowser, strangerBrowser, studentBrowser, peerBrowser] = sessions;
  const studentRaw = (await rawSession(student.credentials)).scoped;
  const teacherRaw = (await rawSession(teacher.credentials)).scoped;
  const today = localDate();
  const first = dayOffset(today, -20);
  const observed = dayOffset(today, -1);
  const last = dayOffset(today, 21);
  const branch = sql("select id from public.branches where code='COMP';");
  const semester = sql("select id from public.semesters where number=1;");
  const nextSemester = sql("select id from public.semesters where number=2;");
  const session = insert("academic_years", { name: "Fixture academic session", starts_on: first, ends_on: last });
  const historicalSession = insert("academic_years", {
    name: "Fixture past session", starts_on: dayOffset(today, -50), ends_on: dayOffset(today, -21),
  });
  const division = insert("divisions", { academic_year_id: session, branch_id: branch, semester_id: semester, label: "A" });
  const otherDivision = insert("divisions", { academic_year_id: session, branch_id: branch, semester_id: semester, label: "B" });
  const successorDivision = insert("divisions", { academic_year_id: session, branch_id: branch, semester_id: nextSemester, label: "A" });
  const historicDivision = insert("divisions", { academic_year_id: historicalSession, branch_id: branch, semester_id: semester, label: "A" });
  function subject(code, sem = semester) {
    return insert("subjects", { branch_id: branch, semester_id: sem, code, name: "Fixture " + code });
  }
  const topic = subject("FR02-SUBJECT");
  const elective = subject("FR02-ELECTIVE");
  const wrongSemester = subject("FR02-NEXT", nextSemester);
  function allocate(actor, div, sub, year = session, active = "true") {
    return insert("teacher_assignments", { teacher_id: actor.id, subject_id: sub, division_id: div,
      academic_year_id: year, branch_id: branch, semester_id: semester, active });
  }
  const assignment = allocate(teacher, division, topic);
  const coAssignment = allocate(coTeacher, division, topic);
  const wrongAssignment = allocate(stranger, otherDivision, topic);
  const inactiveAssignment = allocate(teacher, division, elective, session, "false");
  const historicalAssignment = allocate(teacher, historicDivision, topic, historicalSession);
  let profile, peerProfile, enrollment, peerEnrollment, registration, peerRegistration, electiveRegistration, electiveAssignment, assessment, mark, absence, unavailable, daily, zeroDay, result;

  await t.test("Seven tables, direct grants and role checks", async () => {
    const shape = JSON.parse(sql("select jsonb_agg(relname order by relname) from pg_class where relnamespace='public'::regnamespace and relrowsecurity and relname in ('student_profiles','student_enrollments','enrollment_subjects','assessments','academic_records','attendance_records','enrollment_results');"));
    assert.equal(shape.length, 7);
    assert.equal(sql("select count(*) from pg_class where relnamespace='public'::regnamespace and relname in ('student_profiles','student_enrollments','enrollment_subjects','assessments','academic_records','attendance_records','enrollment_results') and (has_any_column_privilege('anon',oid,'SELECT,INSERT,UPDATE') or has_any_column_privilege('authenticated',oid,'INSERT,UPDATE') or has_table_privilege('authenticated',oid,'DELETE'));"), "0");
    const noSession = new BrowserSession();
    await noSession.json(namespace + "student/profile", 401);
    for (const identity of [placement, recruiter, pending, suspended, unassigned]) {
      const session = await login(identity.credentials);
      await session.json(namespace + "student/profile", 403);
    }
    await studentBrowser.json(namespace + "administrator/students", 403);
    await studentBrowser.json(namespace + "student/profile?scope=" + peer.id, 400);
    await teacherBrowser.json(namespace + "teacher/roster?scope=" + wrongAssignment, 404);
    await teacherBrowser.json(namespace + "teacher/roster?scope=" + historicalAssignment, 404);
    await teacherBrowser.json(namespace + "teacher/roster?scope=" + inactiveAssignment, 404);
    assert.ok((await studentRaw.rpc("academics_read", {
      p_actor: admin.id, p_session: randomUUID(), p_resource: "students", p_scope: randomUUID(), p_offset: 0, p_query: "",
    })).error);
    assert.ok((await teacherRaw.rpc("academics_change", {
      p_actor: admin.id, p_session: randomUUID(), p_action: "mark_release", p_target: randomUUID(), p_request: randomUUID(), p_input: {},
    })).error);
    assert.ok((await studentRaw.from("student_profiles").insert({ user_id: student.id, enrollment_number: "Fixture" })).error);
  });

  await t.test("Verified identity, enrollment, subject consistency and ownership", async () => {
    assert.equal((await studentBrowser.json(namespace + "student/profile", 200)).enrollment_number, null);
    const choices = await list(adminBrowser, adminRole, "student-options");
    assert.ok(choices.some(({ id }) => id === student.id));
    assert.ok(!choices.some(({ id }) => id === suspended.id));
    profile = (await write(adminBrowser, adminRole, "student_create", { target: student.id, enrollmentNumber: "00/Fixture-A" })).id;
    peerProfile = (await write(adminBrowser, adminRole, "student_create", { target: peer.id, enrollmentNumber: "00/Fixture-B" })).id;
    await write(adminBrowser, adminRole, "student_create", { target: student.id, enrollmentNumber: "another" }, 409);
    assert.equal((await studentBrowser.json(namespace + "student/profile", 200)).enrollment_number, "00/Fixture-A");
    await write(studentBrowser, studentRole, "profile_edit", { skills: [], interests: [], careerGoals: null, expectedRevision: 1, enrollmentNumber: "bypass" }, 400);
    await write(studentBrowser, studentRole, "profile_edit", { skills: ["Fixture skill"], interests: ["Fixture interest"], careerGoals: null, expectedRevision: 1 });
    await write(studentBrowser, studentRole, "display_name", { fullName: "Fixture Academic student" });
    assert.deepEqual((await studentBrowser.json(namespace + "student/profile", 200)).skills, ["Fixture skill"]);
    assert.ok((await studentRaw.from("student_profiles").select("skills")).error);
    const dates = { startsOn: first, endsBefore: last, divisionId: division, rollNumber: "01" };
    await write(adminBrowser, adminRole, "enrollment_create", { target: profile, ...dates, startsOn: dayOffset(first, -1) }, 400);
    enrollment = (await write(adminBrowser, adminRole, "enrollment_create", { target: profile, ...dates })).id;
    peerEnrollment = (await write(adminBrowser, adminRole, "enrollment_create", { target: peerProfile, ...dates, divisionId: otherDivision })).id;
    await write(adminBrowser, adminRole, "enrollment_create", { target: profile, ...dates }, 409);
    await write(adminBrowser, adminRole, "registration_create", { target: enrollment, subjectId: wrongSemester }, 400);
    registration = (await write(adminBrowser, adminRole, "registration_create", { target: enrollment, subjectId: topic })).id;
    peerRegistration = (await write(adminBrowser, adminRole, "registration_create", { target: peerEnrollment, subjectId: topic })).id;
    electiveRegistration = (await write(adminBrowser, adminRole, "registration_create", { target: enrollment, subjectId: elective })).id;
    await write(adminBrowser, adminRole, "registration_create", { target: enrollment, subjectId: topic }, 409);
    await peerBrowser.json(namespace + "student/registrations?scope=" + enrollment, 404);
    assert.deepEqual((await studentRaw.from("student_enrollments").select("id")).data, [{ id: enrollment }]);
    const roster = await list(teacherBrowser, teacherRole, "roster", assignment);
    assert.deepEqual(roster.map(({ id }) => id), [registration]);
    assert.deepEqual(Object.keys(roster[0]).sort(), ["full_name", "id", "roll_number"]);
    assert.deepEqual((await list(adminBrowser, adminRole, "divisions")).find(({ id }) => id === division).can_place, true);
    const listed = await adminBrowser.json("/api/institution/admin/divisions", 200);
    assert.equal(listed.items.find(({ id }) => id === division).canCorrect, false);
  });

  await t.test("Assessments, draft privacy, explicit absence and attendance denominators", async () => {
    const definition = { divisionId: division, subjectId: topic, assessmentKey: "fixture-sitting-01", assessmentType: "Verified fixture type",
      title: "Fixture assessment", assessedOn: observed, maximumMarks: "40.5" };
    await write(adminBrowser, adminRole, "assessment_create", { ...definition, maximumMarks: "0" }, 400);
    await write(adminBrowser, adminRole, "assessment_create", { ...definition, subjectId: wrongSemester }, 400);
    assessment = (await write(adminBrowser, adminRole, "assessment_create", definition)).id;
    const absentAssessment = (await write(adminBrowser, adminRole, "assessment_create", { ...definition, assessmentKey: "fixture-sitting-02", title: "Fixture absence" })).id;
    const missingAssessment = (await write(adminBrowser, adminRole, "assessment_create", { ...definition, assessmentKey: "fixture-sitting-03", title: "Fixture unavailable" })).id;
    await write(adminBrowser, adminRole, "assessment_create", { ...definition, assessmentKey: "fixture-sitting-04", title: "Fixture unobserved" });
    const entry = { assignmentId: assignment, target: registration, assessmentId: assessment, observation: "scored", obtainedMarks: "0" };
    await write(teacherBrowser, teacherRole, "mark_enter", { ...entry, obtainedMarks: "-1" }, 400);
    await write(teacherBrowser, teacherRole, "mark_enter", { ...entry, obtainedMarks: "41" }, 400);
    await write(teacherBrowser, teacherRole, "mark_enter", { ...entry, target: peerRegistration }, 403);
    await write(strangerBrowser, teacherRole, "mark_enter", { ...entry, assignmentId: wrongAssignment }, 403);
    mark = (await write(teacherBrowser, teacherRole, "mark_enter", entry)).id;
    absence = (await write(teacherBrowser, teacherRole, "mark_enter", { ...entry, assessmentId: absentAssessment, observation: "absent", obtainedMarks: null })).id;
    unavailable = (await write(teacherBrowser, teacherRole, "mark_enter", { ...entry, assessmentId: missingAssessment, observation: "unavailable", obtainedMarks: null })).id;
    assert.deepEqual((await studentRaw.from("academic_records").select("id")).data, []);
    assert.ok((await teacherRaw.from("academic_records").select("id")).data.some(({ id }) => id === mark));
    const studentMarks = await list(studentBrowser, studentRole, "marks", enrollment);
    assert.equal(studentMarks.length, 4);
    assert.ok(studentMarks.every(({ id, observation }) => id === null && observation === null));
    const assessmentRow = (await list(adminBrowser, adminRole, "assessments", division)).find(({ id }) => id === assessment);
    await change(adminBrowser, adminRole, "assessment_correct", assessmentRow, {
      assessmentKey: "different", assessmentType: definition.assessmentType, title: definition.title,
      assessedOn: observed, maximumMarks: "1", reason: "Would rewrite a used definition",
    }, 409);
    const observation = { assignmentId: assignment, target: registration, attendedOn: observed, attendedSessions: 0, totalSessions: 2 };
    await write(teacherBrowser, teacherRole, "attendance_enter", { ...observation, attendedSessions: 3 }, 400);
    await write(teacherBrowser, teacherRole, "attendance_enter", { ...observation, attendedOn: dayOffset(today, 1) }, 400);
    daily = (await write(teacherBrowser, teacherRole, "attendance_enter", observation)).id;
    zeroDay = (await write(teacherBrowser, teacherRole, "attendance_enter", {
      ...observation, attendedOn: dayOffset(observed, -1), totalSessions: 0,
    })).id;
    await write(teacherBrowser, teacherRole, "attendance_enter", observation, 409);
    const replay = { ...observation, attendedOn: dayOffset(observed, -3), requestId: randomUUID() };
    const concurrent = await Promise.all([
      write(teacherBrowser, teacherRole, "attendance_enter", replay),
      write(teacherBrowser, teacherRole, "attendance_enter", replay),
    ]);
    assert.equal(concurrent[0].id, concurrent[1].id);
    assert.equal(sql("select count(*) from intellilearn_accounts.audit_logs where request_id=" + literal(replay.requestId) + ";"), "1");
    assert.deepEqual(await list(studentBrowser, studentRole, "attendance", enrollment), []);
    await write(teacherBrowser, teacherRole, "mark_release", { target: mark, expectedRevision: 1 }, 404);
    await write(teacherBrowser, adminRole, "mark_release", { target: mark, expectedRevision: 1 }, 403);
  });

  await t.test("Administrative publication, safe retries, displayed zeros and official grading scales", async () => {
    const requestId = randomUUID();
    const publish = { target: mark, expectedRevision: 1, requestId };
    await write(adminBrowser, adminRole, "mark_release", publish);
    await write(adminBrowser, adminRole, "mark_release", publish);
    await write(adminBrowser, adminRole, "mark_release", { ...publish, sourceReference: "Mismatch" }, 409);
    for (const id of [absence, unavailable]) await write(adminBrowser, adminRole, "mark_release", { target: id, expectedRevision: 1 });
    for (const id of [daily, zeroDay]) await write(adminBrowser, adminRole, "attendance_release", { target: id, expectedRevision: 1 });
    const rows = await list(studentBrowser, studentRole, "marks", enrollment);
    assert.equal(rows.find(({ id }) => id === mark).obtained_marks, "0");
    assert.equal(rows.find(({ id }) => id === absence).observation, "absent");
    assert.equal(rows.find(({ id }) => id === unavailable).observation, "unavailable");
    assert.equal(rows.find(({ id }) => id === null).title, "Fixture unobserved");
    assert.deepEqual((await list(studentBrowser, studentRole, "attendance-totals", enrollment))
      .map(({ attended_sessions, total_sessions }) => [attended_sessions, total_sessions]), [[0, 2]]);
    assert.equal((await list(studentBrowser, studentRole, "attendance", enrollment)).find(({ id }) => id === zeroDay).total_sessions, 0);
    const grade = { target: enrollment, publishedOn: today, resultCode: "Fixture official backlog", cgpa: "7.25", cgpaScaleMax: "10", sgpa: "3.2", sgpaScaleMax: "4" };
    await write(adminBrowser, adminRole, "result_create", { ...grade, sgpa: "4.01" }, 400);
    await write(adminBrowser, adminRole, "result_create", { ...grade, cgpaScaleMax: "0" }, 400);
    result = (await write(adminBrowser, adminRole, "result_create", grade)).id;
    assert.deepEqual(await list(studentBrowser, studentRole, "results", enrollment), []);
    await write(adminBrowser, adminRole, "result_release", { target: result, expectedRevision: 1 });
    const [issued] = await list(studentBrowser, studentRole, "results", enrollment);
    assert.equal(issued.sgpa_scale_max, "4");
    assert.equal(issued.cgpa, "7.25");
    assert.equal(issued.result_code, grade.resultCode);
    assert.equal(sql("select count(*) from intellilearn_accounts.audit_logs where request_id=" + literal(requestId) + ";"), "1");
  });

  await t.test("Browser view shows released records and workspaces at mobile width", () =>
    withBrowser(async ({ command, evaluate, waitText, waitFor, click, setValue, useSession }) => {
      await useSession(studentBrowser);
      await command("Page.navigate", { url: origin + "/account/student/academics" });
      await waitText("main", "Self-reported information");
      await waitText("main", "Official academic information");
      await waitText("main", "Fixture academic session");
      await click("main button", "View academic records");
      await waitText("main", "0 / 40.5");
      await waitText("main", "Absent");
      await waitText("main", "Marks unavailable");
      await waitText("main", "No released observation");
      await waitText("main", "No sessions expected");
      await waitText("main", "SGPA 3.2 / 4");
      assert.ok(await evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"));
      assert.ok(!(await evaluate("document.documentElement.innerHTML")).includes(secret));
      const assets = await evaluate("[...document.scripts].map(script => script.src).filter(url => url.startsWith(location.origin + '/_next/'))");
      for (const asset of assets) assert.ok(!(await (await globalThis.fetch(asset)).text()).includes(secret));
      await useSession(adminBrowser);
      await command("Page.navigate", { url: origin + "/account/administrator/students" });
      await waitText("main select:not([name])", "Fixture Academic");
      await click("nav button", "Assessments");
      await waitText("main", "Assessment definitions");
      await useSession(teacherBrowser);
      await command("Page.navigate", { url: origin + "/account/teacher/academics" });
      await waitText("main", "Current allocation");
      await waitText("main select", "FR02-SUBJECT");
      await evaluate("(() => {const select = document.querySelector('main select'); select.value = " +
        JSON.stringify(assignment) + "; select.dispatchEvent(new Event('change', {bubbles: true}));})()");
      await waitText("main", "Registered students");
      await waitText("main", "Fixture Academic student");
      await waitText("main", "Record attendance");
      await click("main summary", "Record attendance");
      await waitText('details[open] select[name=registrationId]', "Fixture Academic student");
      const setSelection = (selector, id) => evaluate(
        "(() => {const select = document.querySelector(" + JSON.stringify(selector) + "); select.value = " +
        JSON.stringify(id) + "; select.dispatchEvent(new Event('change', {bubbles: true}));})()",
      );
      await setSelection("details[open] select[name=registrationId]", registration);
      const browserDate = dayOffset(observed, -4);
      await setValue("details[open] input[name=attendedOn]", browserDate);
      await setValue("details[open] input[name=attendedSessions]", "1");
      await setValue("details[open] input[name=totalSessions]", "3");
      await setValue("details[open] input[name=sourceReference]", "Isolated browser attendance source");
      await evaluate("document.querySelector('details[open] input[name=verified]').click()");
      await click("details[open] button", "Save attendance for review");
      await waitText("main [role=status]", "Saved.");
      assert.ok(!(await list(studentBrowser, studentRole, "attendance", enrollment)).some(({ attended_on }) => attended_on === browserDate));

      await useSession(adminBrowser);
      await command("Page.navigate", { url: origin + "/account/administrator/students" });
      await waitText("main select:not([name])", "00/Fixture-A");
      await setSelection("main select:not([name])", profile);
      await waitText("main", "Fixture academic session");
      await click("main button", "View academic records");
      await waitText("main", browserDate);
      // The same observation is identified independently of other unpublished rows.
      const item = "li:has(h3)";
      await evaluate("(() => {const row = [...document.querySelectorAll(" + JSON.stringify(item) + ")].find(el => el.querySelector('h3')?.textContent.includes(" +
        JSON.stringify(browserDate) + ")); [...row.querySelectorAll('summary')].find(el => el.textContent === 'Verify and release').click();})()");
      const releaseFields = "details[open] form:has(button[type=submit])";
      await evaluate("(() => {const form = [...document.querySelectorAll(" + JSON.stringify(releaseFields) +
        ")].find(el => el.querySelector('button[type=submit]').textContent === 'Release record'); form.id = 'test-release';})()");
      await setValue("#test-release input[name=sourceReference]", "Isolated browser publication source");
      await evaluate("document.querySelector('#test-release input[name=verified]').click()");
      await click("#test-release button", "Release record");
      await waitFor(() => evaluate("[...document.querySelectorAll('li:has(h3)')].find(el => el.querySelector('h3')?.textContent.includes(" +
        JSON.stringify(browserDate) + "))?.innerText.includes('Released')"), "attendance publication");
      assert.ok((await list(studentBrowser, studentRole, "attendance", enrollment)).some(({ attended_on }) => attended_on === browserDate));
    }));

  await t.test("FR-16 dashboards preserve role scopes and render authorized operational data", async () => {
    electiveAssignment = allocate(coTeacher, division, elective);
    const noSessions = subject("FR16-ZERO");
    const noSessionsAssignment = allocate(coTeacher, division, noSessions);
    const noSessionsRegistration = (await write(adminBrowser, adminRole, "registration_create", { target: enrollment, subjectId: noSessions })).id;
    const electiveRegistration = (await list(studentBrowser, studentRole, "registrations", enrollment)).find(({ subject_id }) => subject_id === elective);
    for (const [assignmentId, target, attendedSessions, totalSessions] of [
      [electiveAssignment, electiveRegistration.id, 3, 4],
      [noSessionsAssignment, noSessionsRegistration, 0, 0],
    ]) {
      const { id } = await write(coBrowser, teacherRole, "attendance_enter", { assignmentId, target, attendedOn: observed, attendedSessions, totalSessions });
      await write(adminBrowser, adminRole, "attendance_release", { target: id, expectedRevision: 1 });
    }

    const strangerRoster = await teacherBrowser.request("/account/teacher?allocation=" + wrongAssignment);
    assert.equal(strangerRoster.status, 200);
    const rejectedRoster = await strangerRoster.text();
    assert.match(rejectedRoster, /requested allocation is unavailable/i);
    assert.doesNotMatch(rejectedRoster, /Fixture Academic peer/);
    const denied = await peerBrowser.request("/account/administrator/accounts");
    assert.equal(denied.status, 307);
    assert.equal(new URL(denied.headers.get("location"), origin).pathname, "/account/unauthorized");
    const suspendedBrowser = await login(suspended.credentials);
    const blocked = await suspendedBrowser.request("/account/student");
    assert.equal(blocked.status, 307);
    assert.equal(new URL(blocked.headers.get("location"), origin).pathname, "/account/status");

    const [placementBrowser, recruiterBrowser] = await Promise.all([login(placement.credentials), login(recruiter.credentials)]);
    const rawDashboard = await studentBrowser.request("/account/student");
    assert.match(rawDashboard.headers.get("cache-control") ?? "", /\bno-store\b/);
    const dashboardHtml = await rawDashboard.text();
    assert.match(dashboardHtml, /Loading dashboard/);
    assert.ok(!dashboardHtml.includes(secret));
    const flight = await globalThis.fetch(origin + "/account/student", {
      headers: { RSC: "1", Cookie: [...studentBrowser.cookies].map(([name, value]) => name + "=" + value).join("; ") },
    });
    assert.match(flight.headers.get("content-type") ?? "", /text\/x-component/);
    assert.match(flight.headers.get("cache-control") ?? "", /\bno-store\b/);
    const payload = await flight.text();
    assert.ok(!payload.includes(secret));
    assert.doesNotMatch(payload, /Fixture Academic peer|Draft records/);

    const signature = "public.academics_read(uuid,uuid,text,uuid,integer,text)";
    sql("revoke execute on function " + signature + " from service_role;");
    try {
      const unavailable = await studentBrowser.request("/account/student");
      assert.equal(unavailable.status, 200);
      const html = await unavailable.text();
      assert.match(html, /This section could not be loaded/);
      assert.doesNotMatch(html, /No current enrollment/);
    } finally {
      sql("grant execute on function " + signature + " to service_role;");
    }

    const draftCount = (table) => Number(sql("select count(*) from public." + table + " where released_at is null and voided_at is null;"));
    await verifyDashboardBrowser({
      admin: adminBrowser, teacher: teacherBrowser, student: studentBrowser, peer: peerBrowser,
      placement: placementBrowser, recruiter: recruiterBrowser, assignment,
      expected: {
        accounts: {
          "Total accounts": Number(sql("select count(*) from public.profiles;")),
          "Active Students": Number(sql("select count(*) from public.profiles p join public.user_roles r on p.id=r.user_id where p.account_status='active' and r.role_code='student';")),
          "Active Teachers": Number(sql("select count(*) from public.profiles p join public.user_roles r on p.id=r.user_id where p.account_status='active' and r.role_code='teacher';")),
          "Pending approvals": 0,
        },
        drafts: { Marks: draftCount("academic_records"), Attendance: draftCount("attendance_records"), "Official results": draftCount("enrollment_results") },
      },
    });
  });

  await t.test("FR-05 prediction ownership, cutoff, history, service failure and activation exclusion", () =>
    verifyPredictionApplication({ adminBrowser, teacherBrowser, studentBrowser, peerBrowser, studentRaw,
      placement, recruiter, pending, suspended, registration, peerRegistration, division, topic, absence, predictionTransport }));

  await t.test("FR-06 benchmarks, configuration, publication, subject ranking, assignment scope and browser flows", async () => {
    predictionTransport.disconnect();
    await verifyWeakAreaApplication({
      adminBrowser, teacherBrowser, strangerBrowser, electiveBrowser: coBrowser, studentBrowser, peerBrowser, studentRaw, teacherRaw,
      deniedBrowsers: await Promise.all([placement, recruiter, pending, suspended].map(({ credentials }) => login(credentials))),
      division, topic, elective, registration, electiveRegistration, peerRegistration, assignment, wrongAssignment, electiveAssignment,
      inactiveAssignment, historicalAssignment, assessment, mark, absence, unavailable, observed,
      write: (role, action, body) => write(role === adminRole ? adminBrowser : coBrowser, role, action, body),
      list: (role, resource, scope) => list(adminBrowser, role, resource, scope),
    });
  });

  let learningPlan;
  await t.test("FR-04 recommendations, plans, resource verification, ownership and browser workflows", async () => {
    const standalone = subject("FR04-FREE");
    const missing = (await write(adminBrowser, adminRole, "registration_create", { target: enrollment, subjectId: standalone })).id;
    learningPlan = await verifyLearningApplication({
      admin: adminBrowser, student: studentBrowser, peer: peerBrowser, studentRaw,
      denied: [teacherBrowser, ...await Promise.all([placement, recruiter, pending, suspended].map(({ credentials }) => login(credentials)))],
      missing, insufficient: electiveRegistration,
      prepareBenchmark: async (code, obtainedMarks) => {
        const subjectId = subject(code);
        const assignmentId = allocate(teacher, division, subjectId);
        const { id: registrationId } = await write(adminBrowser, adminRole, "registration_create", { target: enrollment, subjectId });
        const { id: assessmentId } = await write(adminBrowser, adminRole, "assessment_create", {
          divisionId: division, subjectId, assessmentKey: code, assessmentType: "Illustrative quiz",
          title: "Illustrative " + code + " benchmark", assessedOn: observed, maximumMarks: "50",
        });
        const { id: recordId } = await write(teacherBrowser, teacherRole, "mark_enter", {
          assignmentId, target: registrationId, assessmentId, observation: "scored", obtainedMarks,
        });
        await write(adminBrowser, adminRole, "mark_release", { target: recordId, expectedRevision: 1 });
        await adminBrowser.json("/api/weak-areas/targets", 201, { body: {
          ...evidence, action: "create", requestId: randomUUID(), divisionId: division, subjectId, assessmentId,
          assessmentRevision: 1, targetKind: "learning_target", targetPercent: "70", effectiveFrom: null,
        } });
        return { subject: subjectId, registration: registrationId, mark: recordId };
      },
      correct: (entry) => write(adminBrowser, adminRole, "mark_correct", {
        target: entry.mark, expectedRevision: 2, observation: "scored", obtainedMarks: "8", reason: "Illustrative correction",
      }),
      release: (entry) => write(adminBrowser, adminRole, "mark_release", { target: entry.mark, expectedRevision: 3 }),
      removeRegistration: (id) => write(adminBrowser, adminRole, "registration_void", {
        target: id, expectedRevision: 1, reason: "Illustrative registration correction",
      }),
    });
  });

  await t.test("Concurrent corrections, audit rollback, re-release and historical transfer", async () => {
    const released = (await list(teacherBrowser, teacherRole, "marks", assignment)).find(({ id }) => id === mark);
    const edit = { assignmentId: assignment, observation: "scored", obtainedMarks: "9", reason: "Verified correction" };
    await change(coBrowser, teacherRole, "mark_correct", released, { ...edit, assignmentId: coAssignment }, 403);
    const attempts = await Promise.all(["8", "9"].map((obtainedMarks) => teacherBrowser.request(namespace + "teacher/mark_correct", {
      body: { ...evidence, ...edit, obtainedMarks, requestId: randomUUID(), target: mark, expectedRevision: released.revision },
    })));
    assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 409]);
    assert.ok(!(await list(studentBrowser, studentRole, "marks", enrollment)).some(({ id }) => id === mark));
    const corrected = (await list(adminBrowser, adminRole, "marks", enrollment)).find(({ id }) => id === mark);
    assert.equal(corrected.revision, 3);
    assert.equal(sql("select details #>> '{before,obtained_marks}' from intellilearn_accounts.audit_logs where action='academic_mark_correct' and target_id=" + literal(mark) + ";"), "0");
    const requestId = randomUUID();
    sql("create function intellilearn_accounts.fixture_reject_academic_audit() returns trigger language plpgsql as $$ begin raise exception 'Isolated audit failure'; end $$;" +
      "create trigger fixture_reject_academic_audit before insert on intellilearn_accounts.audit_logs for each row when (new.request_id=" +
      literal(requestId) + ") execute function intellilearn_accounts.fixture_reject_academic_audit();");
    try {
      await change(adminBrowser, adminRole, "mark_release", corrected, { requestId }, 503);
      assert.equal(sql("select revision from public.academic_records where id=" + literal(mark) + ";"), "3");
    } finally {
      sql("drop trigger fixture_reject_academic_audit on intellilearn_accounts.audit_logs; drop function intellilearn_accounts.fixture_reject_academic_audit();");
    }
    await change(adminBrowser, adminRole, "mark_release", corrected);
    const [placement] = await list(adminBrowser, adminRole, "enrollments", profile);
    await change(adminBrowser, adminRole, "enrollment_void", placement, { reason: "Would orphan existing observations" }, 409);
    await change(adminBrowser, adminRole, "enrollment_close", placement, {
      reason: "Isolated rollback verification", endReason: "transfer", endsBefore: today,
      successor: { divisionId: successorDivision, endsBefore: today, rollNumber: null },
    }, 400);
    assert.equal((await list(adminBrowser, adminRole, "enrollments", profile))[0].revision, placement.revision);
    await change(adminBrowser, adminRole, "enrollment_close", placement, {
      reason: "Verified manual change", endReason: "transfer", endsBefore: today,
      successor: { divisionId: successorDivision, endsBefore: last, rollNumber: null },
    });
    const history = await list(studentBrowser, studentRole, "enrollments");
    assert.deepEqual(history.map(({ status, semester }) => [status, semester]), [["current", 2], ["ended", 1]]);
    assert.equal((await list(teacherBrowser, teacherRole, "roster", assignment)).length, 0);
    await teacherBrowser.json(teacherWeakAreaUrl(assignment, registration), 404);
    assert.equal((await studentBrowser.json("/api/weak-areas", 200)).status, "no_registrations");
    if (learningPlan) assert.equal((await studentBrowser.json("/api/personalized-learning/plans/" + learningPlan, 200)).staleReason, "enrollment_changed");
    assert.ok((await list(studentBrowser, studentRole, "registrations", enrollment)).some(({ id }) => id === registration));
    assert.ok((await list(studentBrowser, studentRole, "marks", enrollment)).some(({ id }) => id === mark));
    await change(teacherBrowser, teacherRole, "mark_correct", { ...corrected, revision: 4 }, edit, 403);
    await change(adminBrowser, adminRole, "mark_correct", { ...corrected, revision: 4 }, {
      observation: "scored", obtainedMarks: "10", reason: "Historical verified correction",
    });
    assert.equal(sql("select count(*) from intellilearn_accounts.audit_logs where actor_id=" + literal(admin.id) +
      " and target_id=" + literal(mark) + " and details ->> 'reason'='Historical verified correction';"), "1");
    await change(adminBrowser, adminRole, "mark_release", { id: mark, revision: 5 });
    assert.equal((await list(studentBrowser, studentRole, "marks", enrollment)).find(({ id }) => id === mark).obtained_marks, "10");
    await change(adminBrowser, adminRole, "mark_void", { id: mark, revision: 6 }, { reason: "Verified erroneous record" });
    assert.ok(!(await list(studentBrowser, studentRole, "marks", enrollment)).some(({ id }) => id === mark));
    assert.equal(sql("select recorded_by_assignment_id from public.academic_records where id=" + literal(mark) + " and voided_at is not null;"), assignment);
    assert.throws(() => sql("update public.teacher_assignments set teacher_id=" + literal(stranger.id) + " where id=" + literal(assignment) + ";"), /referenced_record/);
    assert.throws(() => sql("delete from public.student_profiles where id=" + literal(profile) + ";"), /foreign key constraint/);
  });

  await t.test("Teacher analytics uses released assignment records and the shared FR-06 engine", () =>
    verifyTeacherAnalytics({
      admin: adminBrowser, teacher: teacherBrowser, stranger: strangerBrowser, student: studentBrowser,
      first, last, observed, division, otherAssignment: wrongAssignment, historicalAssignment,
      otherRegistration: peerRegistration, createSubject: subject, insert,
      allocate: (subjectId) => allocate(teacher, division, subjectId),
      allocateAs: (actor, subjectId) => allocate(actor, division, subjectId),
      write: (role, action, body) => write(role === adminRole ? adminBrowser : teacherBrowser, role, action, body),
    }));

  await t.test("Same-token suspension and revocation remove academic access", async () => {
    await adminBrowser.json("/api/auth/suspend", 200, { body: { target: student.id, confirmed: true, requestId: randomUUID() } });
    await studentBrowser.json(namespace + "student/profile", 403);
    await studentBrowser.json("/api/predictions?registrationId=" + registration, 403);
    await studentBrowser.json("/api/weak-areas", 403);
    await studentBrowser.json("/api/personalized-learning/recommendations", 403);
    if (learningPlan) await studentBrowser.json("/api/personalized-learning/plans/" + learningPlan, 403);
    assert.deepEqual((await studentRaw.from("academic_records").select("id")).data, []);
    assert.deepEqual((await studentRaw.from("student_profiles").select("id")).data, []);
    await teacherBrowser.json("/api/auth/logout", 200, { body: {} });
    await teacherBrowser.json(namespace + "teacher/allocations", 401);
    await teacherBrowser.json(teacherWeakAreaUrl(assignment, registration), 401);
  });
});
