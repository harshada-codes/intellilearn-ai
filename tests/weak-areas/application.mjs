import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL, URLSearchParams } from "node:url";
import { origin, secret, sql } from "../authentication/fixtures.mjs";
import { withBrowser } from "../institutional/browser.mjs";
import { BrowserSession, dayOffset, literal, localDate } from "../institutional/fixtures.mjs";

const endpoint = "/api/weak-areas";
const management = endpoint + "/targets";
const axe = readFileSync(new URL("../../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const scopeUrl = (divisionId, subjectId) => management + "?" + new URLSearchParams({ divisionId, subjectId });
const studentUrl = (registrationId) => endpoint + "?" + new URLSearchParams({ registrationId });
export const teacherWeakAreaUrl = (assignmentId, registrationId) =>
  endpoint + "/teacher?" + new URLSearchParams({ assignmentId, registrationId });

export async function verifyWeakAreaApplication({
  adminBrowser, teacherBrowser, strangerBrowser, electiveBrowser, studentBrowser, peerBrowser, studentRaw, teacherRaw,
  deniedBrowsers, division, topic, elective, registration, electiveRegistration, peerRegistration, assignment, wrongAssignment,
  electiveAssignment, inactiveAssignment, historicalAssignment, assessment, mark, absence, unavailable, observed, write, list,
}) {
  const view = () => studentBrowser.json(studentUrl(registration), 200);
  const electiveView = () => studentBrowser.json(studentUrl(electiveRegistration), 200);
  const versions = (subjectId = topic) => adminBrowser.json(scopeUrl(division, subjectId), 200);
  const teacherView = (scope, student, status = 200) => teacherBrowser.json(teacherWeakAreaUrl(scope, student), status);
  const configure = (body, status = body.action === "create" ? 201 : 200) => adminBrowser.json(management, status, { body });
  const verified = { verified: true, sourceReference: "Isolated FR-06 source" };
  const targetFields = (assessmentId, targetPercent, effectiveFrom = null) => ({
    assessmentId, assessmentRevision: 1, targetPercent, targetKind: "learning_target", effectiveFrom,
  });
  const create = (subjectId, assessmentId, targetPercent) => ({
    ...verified, ...targetFields(assessmentId, targetPercent), action: "create", divisionId: division, subjectId, requestId: randomUUID(),
  });
  const change = async (action, fields, status) => {
    const [current] = await versions();
    return configure({ ...verified, action, targetId: current.id, expectedRevision: current.revision,
      reason: "Authorized fixture change", requestId: randomUUID(), ...fields }, status);
  };
  const source = (id) => sql("select assessment_id from public.academic_records where id=" + literal(id) + ";");
  assert.equal((await view()).reason, "no_target");
  assert.equal((await view()).status, "target_unavailable");
  await new BrowserSession().json(endpoint, 401);
  await new BrowserSession().json(teacherWeakAreaUrl(assignment, registration), 401);
  for (const browser of deniedBrowsers) {
    await browser.json(endpoint, 403);
    await browser.json(teacherWeakAreaUrl(assignment, registration), 403);
  }
  await studentBrowser.json(teacherWeakAreaUrl(assignment, registration), 403);
  await teacherBrowser.json(endpoint, 403);
  await teacherBrowser.json(scopeUrl(division, topic), 403);
  await studentBrowser.json(management, 403, { body: create(topic, assessment, "70") });
  await adminBrowser.json(management, 403, { body: create(topic, assessment, "70"), requestOrigin: "http://127.0.0.1:1" });
  assert.equal((await peerBrowser.json(studentUrl(registration), 404)).code,
    (await peerBrowser.json(studentUrl(randomUUID()), 404)).code);
  await teacherView(assignment, peerRegistration, 404);
  await electiveBrowser.json(teacherWeakAreaUrl(electiveAssignment, registration), 404);
  await teacherView(inactiveAssignment, electiveRegistration, 404);
  await teacherView(historicalAssignment, registration, 404);
  await teacherView(wrongAssignment, peerRegistration, 404);
  await strangerBrowser.json(teacherWeakAreaUrl(wrongAssignment, registration), 404);
  await teacherBrowser.json(teacherWeakAreaUrl(assignment, registration) + "&studentId=" + randomUUID(), 400);
  assert.ok((await studentRaw.rpc("weak_area_results", { p_actor: randomUUID(), p_session: randomUUID() })).error);
  assert.ok((await teacherRaw.rpc("weak_area_results", {
    p_actor: randomUUID(), p_session: randomUUID(), p_registration: registration, p_assignment: assignment,
  })).error);
  assert.ok((await studentRaw.rpc("weak_area_target_change", {
    p_actor: randomUUID(), p_session: randomUUID(), p_action: "create", p_request: randomUUID(), p_input: {},
  })).error);
  assert.equal(sql("select relrowsecurity from pg_class where oid='intellilearn_weak_area.subject_targets'::regclass;"), "t");
  assert.equal(sql("select has_table_privilege('authenticated','intellilearn_weak_area.subject_targets','SELECT');"), "f");

  for (const percent of ["-1", "101", "60.001", "NaN", 70]) await configure(create(topic, assessment, percent), 400);
  await configure(create(elective, assessment, "70"), 409);
  await configure({ ...create(topic, assessment, "70"), effectiveFrom: dayOffset(localDate(), -1) + "T12:00" }, 400);
  const body = create(topic, assessment, "70");
  const { id: first } = await configure(body);
  assert.equal((await configure(body)).id, first);
  assert.equal((await configure({ ...body, targetPercent: "71" }, 409)).code, "request_conflict");
  await configure(create(topic, assessment, "72"), 409);
  const zero = await view();
  assert.equal(zero.status, "weak");
  assert.equal(zero.observedPercent, "0.00");
  assert.equal(zero.gapPercentagePoints, "70.00");
  assert.equal(zero.evidence.earnedMarks, "0");
  assert.equal(zero.benchmark.maximumMarks, "40.5");
  assert.equal(zero.evidence.id, mark);
  assert.equal(zero.enrollmentId, (await studentBrowser.json(endpoint, 200)).enrollmentId);
  assert.equal(zero.methodVersion, "fr06-single-assessment-v1");
  assert.equal(zero.target.id, first);
  const scoped = await teacherView(assignment, registration);
  assert.equal(scoped.assignmentId, assignment);
  assert.equal(scoped.evidence.id, mark);
  assert.deepEqual(scoped.target, zero.target);
  assert.ok(!JSON.stringify(scoped).includes(verified.sourceReference));

  const electiveBenchmark = (await write("administrator", "assessment_create", {
    divisionId: division, subjectId: elective, assessmentKey: "FR06-elective", assessmentType: "Fixture quiz",
    title: "Fixture elective benchmark", assessedOn: observed, maximumMarks: "50",
  })).id;
  const electiveScore = (await write("teacher", "mark_enter", {
    target: electiveRegistration, assignmentId: electiveAssignment, assessmentId: electiveBenchmark,
    observation: "scored", obtainedMarks: "36",
  })).id;

  await withBrowser(async ({ command, evaluate, waitText, waitFor, click, setValue, useSession }) => {
    await useSession(adminBrowser);
    await command("Page.navigate", { url: origin + "/account/administrator/weak-area-targets" });
    await waitText("h1", "Weak area targets");
    async function select(label, id) {
      const script = "(() => { const select = [...document.querySelectorAll('main label')]" +
        ".find(label => label.querySelector('span')?.textContent === " + JSON.stringify(label) + ")?.querySelector('select');" +
        "if (!select || ![...select.options].some(option => option.value === " + JSON.stringify(id) + ")) return false;" +
        "select.value = " + JSON.stringify(id) + "; select.dispatchEvent(new Event('change', { bubbles: true })); return true; })()";
      await waitFor(() => evaluate(script), label + " options");
    }
    await select("Division", division);
    await select("Subject", elective);
    await waitText("main", "No target versions");
    await click("main button", "Configure target");
    await select("Benchmark assessment", electiveBenchmark);
    await select("Target type", "learning_target");
    await setValue("input[name=targetPercent]", "80");
    await setValue("input[name=sourceReference]", "Isolated browser target source");
    await evaluate("document.querySelector('input[name=verified]').click()");
    await evaluate("document.querySelector('form:has(input[name=targetPercent])').requestSubmit()");
    await waitText("main", "Target configuration saved");
    await waitText("main", "Fixture elective benchmark");
    const audit = async () => {
      await evaluate(axe);
      assert.deepEqual(await evaluate("axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] }).then(r => r.violations.map(v => v.id))"), []);
      assert.ok(await evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"));
      assert.ok(!(await evaluate("document.documentElement.innerHTML")).includes(secret));
      for (const asset of await evaluate("[...document.scripts].map(s => s.src).filter(src => src.startsWith(location.origin))")) {
        assert.ok(!(await (await globalThis.fetch(asset)).text()).includes(secret));
      }
    };
    await audit();
    assert.equal((await electiveView()).reason, "no_released_mark");
    assert.equal((await electiveBrowser.json(teacherWeakAreaUrl(electiveAssignment, electiveRegistration), 200)).evidence, null);
    await write("administrator", "mark_release", { target: electiveScore, expectedRevision: 1 });
    await useSession(studentBrowser);
    await command("Page.navigate", { url: origin + "/account/student" });
    await waitText("main", "Review observed performance");
    await click("main a", "Review observed performance");
    await waitText("h1", "Weak areas");
    await waitText("main", "72.00%");
    await waitText("main", "8.00 pp");
    await waitText("main", "Priority 1");
    await waitText("main", "Priority 2");
    assert.ok(!(await evaluate("document.documentElement.innerHTML")).includes("Isolated browser target source"));
    await audit();
  });

  const ranked = (await studentBrowser.json(endpoint, 200)).items;
  assert.deepEqual(ranked.filter(({ rank }) => rank !== null).map(({ registrationId, rank }) => [registrationId, rank]),
    [[registration, 1], [electiveRegistration, 2]]);
  assert.equal(ranked[2].status, "target_unavailable");
  const normalized = await electiveView();
  assert.equal(normalized.observedPercent, "72.00");
  assert.equal(normalized.gapPercentagePoints, "8.00");

  const [electiveTarget] = await versions(elective);
  const replacement = (expectedRevision, percent) => ({ ...verified, ...targetFields(electiveBenchmark, percent),
    action: "replace", targetId: electiveTarget.id, expectedRevision, reason: "Verify exact threshold", requestId: randomUUID() });
  const competing = await Promise.all(["72", "72"].map((percent) =>
    adminBrowser.request(management, { body: replacement(electiveTarget.revision, percent) })));
  assert.deepEqual(competing.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await electiveView()).status, "target_met");
  assert.equal((await electiveView()).gapPercentagePoints, "0.00");
  assert.equal((await electiveView()).target.version, 2);
  await write("administrator", "mark_correct", {
    target: electiveScore, expectedRevision: 2, observation: "scored", obtainedMarks: "20", reason: "Verified fixture correction",
  });
  assert.equal((await electiveView()).reason, "no_released_mark");
  assert.equal((await electiveView()).evidence, null);
  await write("administrator", "mark_release", { target: electiveScore, expectedRevision: 3 });
  const corrected = await electiveView();
  assert.equal(corrected.evidence.revision, 4);
  assert.equal(corrected.observedPercent, "40.00");
  assert.equal(corrected.gapPercentagePoints, "32.00");
  await write("administrator", "mark_void", { target: electiveScore, expectedRevision: 4, reason: "Verified fixture void" });
  assert.equal((await electiveView()).reason, "no_released_mark");
  assert.equal((await electiveView()).gapPercentagePoints, null);

  const absentAssessment = source(absence);
  const scheduled = await change("replace", targetFields(absentAssessment, "70", dayOffset(localDate(), 1) + "T12:00"));
  assert.equal((await view()).target.id, first, "Future target does not apply early");
  assert.equal((await versions())[0].state, "scheduled");
  await change("retire", {});
  assert.equal((await versions()).find(({ id }) => id === scheduled.id).state, "cancelled");
  const active = (await versions()).find(({ state }) => state === "current");
  const swap = (assessmentId, extra = {}) => configure({
    ...verified, action: "replace", targetId: active.id, expectedRevision: active.revision, reason: "Verified benchmark switch",
    ...targetFields(assessmentId, "70"), ...extra, requestId: randomUUID(),
  });
  await swap(absentAssessment, { targetKind: "institutional_threshold" });
  // FR-05 corrected and withdrew this shared fixture before disconnecting its service.
  assert.equal((await view()).reason, "no_released_mark");
  await write("administrator", "mark_correct", {
    target: absence, expectedRevision: 3, observation: "absent", reason: "Restore verified fixture absence",
  });
  await write("administrator", "mark_release", { target: absence, expectedRevision: 4 });
  assert.equal((await view()).reason, "absent");
  assert.equal((await view()).target.kind, "institutional_threshold");
  assert.equal((await view()).observedPercent, null);
  await change("replace", targetFields(source(unavailable), "70"));
  assert.equal((await view()).reason, "marks_unavailable");
  assert.equal((await view()).status, "insufficient_evidence");
  const unused = (await list("administrator", "assessments", division)).find(({ assessment_key }) => assessment_key === "fixture-sitting-04");
  await change("replace", targetFields(unused.id, "0"));
  assert.equal((await view()).reason, "no_released_mark");
  await write("administrator", "assessment_void", { target: unused.id, expectedRevision: 1, reason: "Fixture benchmark void" });
  assert.equal((await view()).reason, "benchmark_unavailable");
  assert.equal((await view()).targetPercent, null);
  await change("retire", {});
  assert.equal((await view()).reason, "no_target");
}
