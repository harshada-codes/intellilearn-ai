import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL, URLSearchParams } from "node:url";
import { origin, secret } from "../authentication/fixtures.mjs";
import { withBrowser } from "../institutional/browser.mjs";
import { BrowserSession, dayOffset, fixtureAccount, login } from "../institutional/fixtures.mjs";
import { teacherWeakAreaUrl } from "../weak-areas/application.mjs";

const axe = readFileSync(new URL("../../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const base = "/account/teacher/";
const academicApi = "/api/academics/teacher/";
const sourceReference = "Isolated illustrative Teacher evidence";

export async function verifyTeacherAnalytics(context) {
  const { admin, teacher, stranger, student, first, last, observed, division, otherAssignment,
    historicalAssignment, otherRegistration, createSubject, allocate, insert, write } = context;
  const topic = createSubject("ILLUSTRATIVE-ANALYTICS");
  const noTargetTopic = createSubject("ILLUSTRATIVE-NO-TARGET");
  const assignment = allocate(topic);
  const noTargetAssignment = allocate(noTargetTopic);
  const path = (view, query = {}) => base + view + "?" + new URLSearchParams({ allocation: assignment, ...query });
  const registrations = [];
  let firstEnrollment;
  for (let index = 0; index < 26; index += 4) {
    const batch = Array.from({ length: Math.min(4, 26 - index) }, (_, offset) => String(index + offset + 1).padStart(2, "0"));
    const accounts = await Promise.all(batch.map((number) => fixtureAccount("Illustrative Teacher Roster " + number, "student")));
    for (const [offset, account] of accounts.entries()) {
      const number = batch[offset];
      const profile = insert("student_profiles", { user_id: account.id, enrollment_number: "ILLUSTRATIVE-" + number });
      const enrollment = insert("student_enrollments", {
        student_id: profile, division_id: division, starts_on: first, ends_before: last, roll_number: "EX-" + number,
      });
      firstEnrollment ??= enrollment;
      registrations.push(insert("enrollment_subjects", { enrollment_id: enrollment, subject_id: topic }));
    }
  }
  const noTargetRegistration = insert("enrollment_subjects", { enrollment_id: firstEnrollment, subject_id: noTargetTopic });
  const assessment = (await write("administrator", "assessment_create", {
    divisionId: division, subjectId: topic, assessmentKey: "illustrative-benchmark", assessmentType: "Illustrative quiz",
    title: "Illustrative benchmark", assessedOn: observed, maximumMarks: "40.5",
  })).id;
  const lab = (await write("administrator", "assessment_create", {
    divisionId: division, subjectId: topic, assessmentKey: "illustrative-other-sitting", assessmentType: "Illustrative lab",
    title: "Illustrative lab", assessedOn: dayOffset(observed, -2), maximumMarks: "0.68",
  })).id;
  const labMark = await write("teacher", "mark_enter", {
    assignmentId: assignment, target: registrations[0], assessmentId: lab, observation: "scored", obtainedMarks: "0.17",
  });
  await write("administrator", "mark_release", { target: labMark.id, expectedRevision: 1 });
  for (const [index, [observation, obtainedMarks]] of [
    ["scored", "0"], ["scored", "40.5"], ["scored", "17"], ["absent", null], ["unavailable", null],
  ].entries()) {
    const mark = await write("teacher", "mark_enter", {
      assignmentId: assignment, target: registrations[index], assessmentId: assessment, observation, obtainedMarks,
    });
    if (index !== 2) await write("administrator", "mark_release", { target: mark.id, expectedRevision: 1 });
  }
  for (const [index, attendedSessions, totalSessions, date] of [
    [0, 0, 2, observed], [1, 3, 4, dayOffset(observed, -1)], [2, 0, 0, observed], [3, 6, 7, observed],
  ]) {
    const row = await write("teacher", "attendance_enter", {
      assignmentId: assignment, target: registrations[index], attendedOn: date, attendedSessions, totalSessions,
    });
    if (index !== 3) await write("administrator", "attendance_release", { target: row.id, expectedRevision: 1 });
  }
  await admin.json("/api/weak-areas/targets", 201, { body: {
    action: "create", requestId: randomUUID(), verified: true, sourceReference, divisionId: division, subjectId: topic,
    assessmentId: assessment, assessmentRevision: 1, targetKind: "learning_target", targetPercent: "70", effectiveFrom: null,
  } });
  await new BrowserSession().json(academicApi + "roster?scope=" + assignment, 401);
  await student.json(academicApi + "marks?scope=" + assignment, 403);
  await stranger.json(academicApi + "attendance?scope=" + assignment, 404);
  await teacher.json(academicApi + "roster?scope=" + historicalAssignment, 404);
  await teacher.json(teacherWeakAreaUrl(assignment, otherRegistration), 404);
  await teacher.json(teacherWeakAreaUrl(assignment, noTargetRegistration), 404);
  await teacher.json("/api/personalized-learning/plans", 403);
  await teacher.json("/api/ai-tutor/conversations", 403);
  await teacher.json("/api/predictions?registrationId=" + registrations[0], 403);
  const deniedPage = await stranger.request(path("analytics"));
  assert.match(await deniedPage.text(), /requested allocation is unavailable/i);
  const crossDivision = await teacher.request(path("roster", { allocation: otherAssignment }));
  assert.match(await crossDivision.text(), /requested allocation is unavailable/i);
  const studentPage = await student.request(path("analytics"));
  assert.match(studentPage.headers.get("location") ?? "", /\/account\/unauthorized/);
  const signedOut = await new BrowserSession().request(path("weak-areas"));
  assert.match(signedOut.headers.get("location") ?? "", /\/auth\/login/);
  const rsc = await globalThis.fetch(origin + path("analytics"), {
    headers: { RSC: "1", Cookie: [...teacher.cookies].map(([name, value]) => name + "=" + value).join("; ") },
  });
  assert.match(rsc.headers.get("cache-control") ?? "", /no-store/);
  assert.ok(!(await rsc.text()).includes(secret));

  await withBrowser(async ({ command, evaluate, waitText, waitFor, useSession, setValue, click }) => {
    const assets = new Set();
    await useSession(teacher);
    const navigate = async (view, query, expected) => {
      await command("Page.navigate", { url: origin + path(view, query) });
      await waitText("main", expected);
      const html = await evaluate("document.documentElement.innerHTML");
      assert.ok(!html.includes(secret));
      assert.ok(!html.includes(sourceReference));
      for (const asset of await evaluate("[...document.scripts].map(s => s.src).filter(src => src.startsWith(location.origin))")) assets.add(asset);
    };
    const audit = async (width, theme) => {
      await command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await evaluate("(() => { const select = [...document.querySelectorAll('select')].find(input => " +
        "[...input.options].map(option => option.value).join(',') === 'system,light,dark'); select.value = " +
        JSON.stringify(theme) + "; select.dispatchEvent(new Event('change', { bubbles: true })); })()");
      await waitFor(() => evaluate("document.documentElement.dataset.theme === " + JSON.stringify(theme)), "Teacher theme");
      assert.ok(await evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"));
      await evaluate(axe);
      assert.deepEqual(await evaluate("axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] }).then(r => r.violations.map(v => v.id))"), []);
    };
    await navigate("roster", {}, "Page 1 of 2");
    await setValue("input[name=q]", "EX-26");
    await click("main button", "Search roster");
    await waitText("main", "1 of 26 current registrations");
    await waitText("main", "Illustrative Teacher Roster 26");
    await audit(320, "light");
    await navigate("analytics", { assessment }, "Marks distribution");
    const marks = await evaluate("document.querySelector('main').innerText");
    for (const part of ["2 / 26 current registrations", "0 / 40.5", "40.5 / 40.5", "Absent", "50%", "No released observation"]) {
      assert.ok(marks.includes(part), part);
    }
    assert.doesNotMatch(marks, /17 \/ 40\.5/);
    const counts = await evaluate("[...document.querySelectorAll('table:has(caption) tbody td')].map(cell => cell.innerText)");
    assert.deepEqual(counts, ["1", "0", "0", "1"]);
    await audit(390, "dark");
    await navigate("analytics", { assessment: lab }, "Marks distribution");
    const labCounts = await evaluate("[...document.querySelectorAll('table:has(caption) tbody td')].map(cell => cell.innerText)");
    assert.deepEqual(labCounts, ["0", "1", "0", "0"]);
    await navigate("analytics", { tab: "student", registration: registrations[0] }, "Dated assessment scores");
    await waitText("main", "Illustrative lab");
    await waitText("main", "0 / 40.5");
    await navigate("analytics", { tab: "attendance" }, "3 / 6");
    await waitText("main", "No sessions expected");
    await waitText("main", "No released attendance");
    assert.doesNotMatch(await evaluate("document.querySelector('main').innerText"), /6 \/ 7/);
    await audit(834, "system");
    await navigate("analytics", { tab: "attendance", from: observed, through: observed }, "0 / 2");
    await navigate("analytics", { tab: "division" }, "Assigned subjects");
    await waitText("main", "3 / 6");
    await navigate("weak-areas", {}, "Assignment weak area summary");
    const summary = await evaluate("[...document.querySelectorAll('main dl > div')].map(item => [item.querySelector('dt').innerText,item.querySelector('dd').innerText])");
    assert.deepEqual(summary, [["Eligible students", "26"], ["Weakness detected", "1"], ["Met target", "1"],
      ["Insufficient evidence", "24"], ["No applicable target", "0"]]);
    await audit(1440, "light");
    await navigate("weak-areas", { registration: registrations[0] }, "70.00 pp");
    await waitText("main", "0.00%");
    await navigate("weak-areas", { registration: registrations[2] }, "No released mark is available");
    await navigate("weak-areas", { allocation: noTargetAssignment }, "Target unavailable");
    await navigate("weak-areas", { allocation: noTargetAssignment, registration: noTargetRegistration }, "No applicable target is configured");
    for (const asset of assets) assert.ok(!(await (await globalThis.fetch(asset)).text()).includes(secret));
  });

  const fixturesTeacher = await fixtureAccount("Illustrative suspended teacher", "teacher");
  const suspended = await login(fixturesTeacher.credentials);
  const empty = await suspended.request(base + "analytics");
  assert.match(await empty.text(), /You have no current teaching allocations/);
  const suspendedAssignment = context.allocateAs(fixturesTeacher, topic);
  await suspended.json(academicApi + "roster?scope=" + suspendedAssignment, 200);
  await admin.json("/api/auth/suspend", 200, { body: { target: fixturesTeacher.id, confirmed: true, requestId: randomUUID() } });
  await suspended.json(academicApi + "roster?scope=" + suspendedAssignment, 403);
  await suspended.json(teacherWeakAreaUrl(suspendedAssignment, registrations[0]), 403);
  const suspendedPage = await suspended.request(path("analytics", { allocation: suspendedAssignment }));
  assert.match(suspendedPage.headers.get("location") ?? "", /\/account\/status/);
}
