import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { origin, secret, sql } from "../authentication/fixtures.mjs";
import { withBrowser } from "../institutional/browser.mjs";
import { BrowserSession, dayOffset, localDate } from "../institutional/fixtures.mjs";

const root = "/api/personalized-learning";
const plans = root + "/plans";
const catalog = root + "/admin/resources";
const page = "/account/student/personalized-learning";
const axe = readFileSync(new URL("../../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const verified = { verified: true, sourceReference: "Illustrative FR-04 fixture source" };

export async function verifyLearningApplication({
  admin, student, peer, denied, studentRaw, prepareBenchmark, missing, insufficient, correct, release, removeRegistration,
}) {
  const today = localDate();
  const recommendations = () => student.json(root + "/recommendations", 200);
  const getPlan = (id) => student.json(plans + "/" + id, 200);
  const taskPath = (planId, taskId) => plans + "/" + planId + "/tasks/" + taskId;
  const setTask = (planId, task, status, expected = 200, requestId = randomUUID()) =>
    student.json(taskPath(planId, task.id), expected, { method: "PATCH", body: { requestId, status, expectedRevision: task.revision } });

  await new BrowserSession().json(plans, 401);
  for (const browser of [admin, ...denied]) await browser.json(root + "/recommendations", 403);
  assert.equal((await peer.json(root + "/recommendations", 200)).items.every((item) => item.registrationId !== missing), true);

  assert.equal(sql("select count(*) from pg_class c where relnamespace='intellilearn_learning'::regnamespace and relkind='r' and relrowsecurity and not has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE');"), "3");
  for (const fn of ["learning_student", "learning_admin"]) {
    assert.ok((await studentRaw.rpc(fn, { p_actor: randomUUID(), p_session: randomUUID(), p_operation: "list", p_input: {} })).error);
    assert.equal(sql("select has_function_privilege('anon','public." + fn + "(uuid,uuid,text,jsonb,uuid)','EXECUTE');"), "f");
  }
  assert.ok((await studentRaw.schema("intellilearn_learning").from("study_plans").select()).error);

  const [first, second, met] = [
    await prepareBenchmark("FR04-A", "0"),
    await prepareBenchmark("FR04-B", "18"),
    await prepareBenchmark("FR04-C", "40"),
  ];
  const live = await recommendations();
  const fr06 = await student.json("/api/weak-areas", 200);
  assert.equal(live.status, "ready");
  assert.deepEqual(live.eligibleDates, Array.from({ length: 7 }, (_, offset) => dayOffset(today, offset)));
  const evidence = (item) => Object.fromEntries(Object.entries(item).filter(([key]) => key !== "objectives" && key !== "resources" && key !== "evaluatedAt"));
  assert.deepEqual(live.items.map(evidence), fr06.items.map(evidence));
  assert.deepEqual(live.items.filter(({ status }) => status === "weak").map(({ registrationId, rank }) => [registrationId, rank]),
    [[first.registration, 1], [second.registration, 2]]);
  assert.equal(live.items.find(({ registrationId }) => registrationId === met.registration).status, "target_met");
  assert.equal(live.items.find(({ registrationId }) => registrationId === missing).status, "target_unavailable");
  assert.equal(live.items.find(({ registrationId }) => registrationId === insufficient).status, "insufficient_evidence");
  assert.equal(live.items.find(({ registrationId }) => registrationId === first.registration).evidence.id, first.mark);
  assert.ok(live.items.every(({ resources }) => resources.length === 0));
  assert.equal((await recommendations()).inputVersion, live.inputVersion);

  const resource = { action: "create", requestId: randomUUID(), ...verified, subjectId: first.subject, title: "Illustrative revision reference",
    type: "reference", applicabilityReference: "Illustrative syllabus mapping", reference: "Illustrative printed handout, exercise section" };
  await student.json(catalog + "?subjectId=" + first.subject, 403);
  await student.json(catalog, 403, { body: resource });
  await admin.json(catalog, 400, { body: { ...resource, url: "javascript:alert(1)", reference: undefined } });
  await admin.json(catalog, 400, { body: { ...resource, url: "https://reader:token@example.test/a", reference: undefined } });
  await admin.json(catalog, 400, { body: { ...resource, verified: false } });
  const original = await admin.json(catalog, 201, { body: resource });
  assert.deepEqual(await admin.json(catalog, 200, { body: resource }), original);
  const changed = { ...verified, action: "replace", requestId: randomUUID(), resourceId: original.id, expectedRevision: 1,
    reason: "Illustrative catalog correction", title: "Illustrative revised reference", type: "practice",
    applicabilityReference: "Illustrative corrected syllabus mapping", url: "https://example.test/study" };
  const active = await admin.json(catalog, 200, { body: changed });
  const catalogList = () => admin.json(catalog + "?subjectId=" + first.subject, 200);
  const listed = (await catalogList()).items;
  assert.equal(listed.find(({ id }) => id === original.id).revision, 2);
  assert.equal(listed.find(({ id }) => id === active.id).replacesId, original.id);
  assert.deepEqual((await recommendations()).items.find(({ registrationId }) => registrationId === first.registration)
    .resources.map(({ id }) => id), [active.id]);
  assert.equal(sql("select count(*) from intellilearn_accounts.audit_logs where action='learning_resource_change';"), "2");

  const availability = live.eligibleDates.map((date, index) => ({ date, minutes: [45, 0, 30, 15, 15, 0, 50][index] }));
  const body = { requestId: randomUUID(), inputVersion: live.inputVersion, expectedPlanId: null, availability, blockMinutes: 15,
    optionalRegistrationIds: [missing, met.registration, insufficient] };
  await student.json(plans, 400, { body: { ...body, availability: availability.map((day) => ({ ...day, minutes: 0 })) } });
  await student.json(plans, 400, { body: { ...body, availability: [{ date: today, minutes: 1441 }] } });
  await student.json(plans, 403, { body, requestOrigin: "http://127.0.0.1:1" });
  await student.json(plans, 409, { body: { ...body, optionalRegistrationIds: [randomUUID()] } });
  const racing = await Promise.all([body, { ...body, requestId: randomUUID() }].map((input) => student.request(plans, { body: input })));
  assert.deepEqual(racing.map(({ status }) => status).sort(), [201, 409]);
  const winningRequest = racing[0].status === 201 ? body : null;
  const { data: firstPlan } = await racing.find(({ status }) => status === 201).json();
  if (winningRequest) {
    assert.deepEqual(await student.json(plans, 200, { body: winningRequest }), firstPlan);
    await student.json(plans, 409, { body: { ...winningRequest, blockMinutes: 16 } });
  }
  assert.equal((await student.json(plans, 200)).currentPlan.id, firstPlan.id);
  const initial = await getPlan(firstPlan.id);
  assert.deepEqual(initial.availability, availability);
  assert.deepEqual(initial.tasks.slice(0, 2).map((task) => [task.registrationId, task.objective, task.provenance.rank]),
    [[first.registration, "review", 1], [second.registration, "review", 2]]);
  assert.ok(initial.tasks.some(({ registrationId }) => registrationId === missing));
  assert.ok(initial.tasks.some(({ registrationId }) => registrationId === met.registration));
  assert.ok(initial.tasks.some(({ registrationId }) => registrationId === insufficient));
  for (const day of availability) {
    assert.ok(initial.tasks.filter(({ date }) => date === day.date).reduce((total, task) => total + task.minutes, 0) <= day.minutes);
  }
  assert.equal(initial.tasks.some(({ date }) => date === availability[1].date), false);
  await peer.json(plans + "/" + firstPlan.id, 404);
  await admin.json(plans + "/" + firstPlan.id, 403);
  const [task] = initial.tasks;
  await peer.json(taskPath(firstPlan.id, task.id), 404, {
    method: "PATCH", body: { requestId: randomUUID(), status: "completed", expectedRevision: 1 },
  });
  const future = initial.tasks.find(({ date }) => date > today);
  await setTask(firstPlan.id, future, "completed", 409);
  const completionRequest = randomUUID();
  const completed = await setTask(firstPlan.id, task, "completed", 200, completionRequest);
  assert.ok(completed.completedAt);
  assert.deepEqual(await setTask(firstPlan.id, task, "completed", 200, completionRequest), completed);
  const undone = await setTask(firstPlan.id, completed, "planned");
  assert.equal(undone.completedAt, null);
  const restored = await setTask(firstPlan.id, undone, "completed");
  assert.ok(restored.completedAt);
  await setTask(firstPlan.id, undone, "completed", 409);

  const replacement = { ...body, requestId: randomUUID(), expectedPlanId: firstPlan.id };
  assert.equal((await student.json(plans, 409, { body: replacement })).code, "confirmation_required");
  const insufficientBudget = live.eligibleDates.map((date, index) => ({ date, minutes: index === 0 ? 15 : 0 }));
  assert.equal((await student.json(plans, 409, {
    body: { ...replacement, availability: insufficientBudget, confirmReplacement: true },
  })).code, "no_schedulable_tasks");
  assert.equal((await student.json(plans, 200)).currentPlan.id, firstPlan.id);
  const next = await student.json(plans, 201, { body: { ...replacement, confirmReplacement: true } });
  assert.deepEqual(await student.json(plans, 200, { body: { ...replacement, confirmReplacement: true } }), next);
  const previous = await getPlan(firstPlan.id);
  assert.equal(previous.state, "archived");
  assert.equal(previous.tasks[0].completedAt, restored.completedAt);
  assert.equal(previous.progress.completedTasks, 1);
  assert.equal(previous.progress.completedPlannedMinutes, 15);
  assert.equal((await student.json(plans, 200)).items[0].id, firstPlan.id);
  const nextPlan = await getPlan(next.id);
  assert.ok(!nextPlan.tasks.some(({ registrationId, objective }) => registrationId === first.registration && objective === "review"));
  assert.ok(nextPlan.tasks.filter(({ date }) => date === today).reduce((total, task) => total + task.minutes, 0) <= 30);
  await setTask(firstPlan.id, restored, "planned", 409);

  await student.json("/api/ai-tutor/context", 200).then((context) => assert.deepEqual(context, { enabled: false, subjects: [] }));
  const tutor = await student.json("/api/ai-tutor/conversations", 201, { body: { requestId: randomUUID() } });
  await student.json("/api/ai-tutor/conversations/" + tutor.id + "/messages", 503, {
    body: { requestId: randomUUID(), text: "Explain binary search.", action: "ask", context: { mode: "general" } },
  }).then((error) => assert.equal(error.code, "provider_setup"));
  const beforeView = sql("select count(*) from intellilearn_tutor.ai_messages;");
  await verifyLearningBrowser({ student, admin, subject: first.subject });
  assert.equal(sql("select count(*) from intellilearn_tutor.ai_messages;"), beforeView);

  await correct(first);
  assert.equal((await getPlan(next.id)).staleReason, "observation_changed");
  assert.equal((await recommendations()).items.find(({ registrationId }) => registrationId === first.registration).evidence, null);
  const todayTask = nextPlan.tasks.find(({ date }) => date === today);
  assert.equal((await setTask(next.id, todayTask, "completed", 409)).code, "plan_stale");
  await release(first);
  assert.equal((await getPlan(next.id)).staleReason, "observation_changed");
  assert.equal((await recommendations()).items.find(({ registrationId }) => registrationId === first.registration).evidence.revision, 4);
  const secondFinding = live.items.find(({ registrationId }) => registrationId === second.registration);
  const [target] = await admin.json("/api/weak-areas/targets?divisionId=" + secondFinding.divisionId + "&subjectId=" + second.subject, 200);
  await admin.json("/api/weak-areas/targets", 200, { body: {
    ...verified, action: "replace", requestId: randomUUID(), targetId: target.id, expectedRevision: target.revision,
    reason: "Illustrative target correction", assessmentId: secondFinding.benchmark.id, assessmentRevision: secondFinding.benchmark.revision,
    targetKind: "learning_target", targetPercent: "36", effectiveFrom: null,
  } });
  assert.equal((await getPlan(next.id)).staleReason, "target_changed");
  assert.equal((await recommendations()).items.find(({ registrationId }) => registrationId === second.registration).status, "target_met");
  await removeRegistration(missing);
  assert.equal((await getPlan(next.id)).staleReason, "registrations_changed");

  await admin.json(catalog, 200, { body: { ...verified, action: "retire", requestId: randomUUID(),
    resourceId: active.id, expectedRevision: 1, reason: "Illustrative resource retired" } });
  assert.ok((await catalogList()).items.every(({ retiredAt }) => !!retiredAt));
  assert.ok((await recommendations()).items.every(({ resources }) => resources.length === 0));
  return next.id;
}

async function verifyLearningBrowser({ student, admin, subject }) {
  const pageResponse = await student.request(page);
  assert.match(pageResponse.headers.get("cache-control") ?? "", /\bno-store\b/);
  assert.ok(!(await pageResponse.text()).includes(secret));
  const flight = await globalThis.fetch(origin + page, {
    headers: { RSC: "1", Cookie: [...student.cookies].map(([key, value]) => key + "=" + value).join("; ") },
  });
  assert.match(flight.headers.get("cache-control") ?? "", /\bno-store\b/);
  assert.ok(!(await flight.text()).includes(secret));

  await withBrowser(async ({ command, evaluate, waitText, waitFor, click, useSession }) => {
    async function audit() {
      await evaluate(axe);
      assert.deepEqual(await evaluate("axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']}).then(r=>r.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})))"), []);
      assert.ok(await evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"));
    }
    await useSession(student);
    await command("Page.navigate", { url: origin + "/account/student" });
    await waitText("main", "Plan your revision");
    await click("main a", "Plan your revision");
    await waitText("h1", "Personalized Learning");
    await waitText("main", "Current study plan");
    await waitText("main", "Illustrative revised reference");
    await waitText("main", "Regenerate study plan");
    await waitText("main", "Rest day");
    await evaluate("document.querySelector('main summary').focus()");
    await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r", unmodifiedText: "\r" });
    await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await waitFor(() => evaluate("!!document.querySelector('main details[open]')"), "keyboard-opened evidence");
    for (const [width, theme] of [[320, "light"], [390, "dark"], [834, "system"], [1440, "light"]]) {
      await command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
      await evaluate("document.documentElement.dataset.theme = " + JSON.stringify(theme));
      await audit();
    }
    for (const asset of await evaluate("[...document.scripts].map(s=>s.src).filter(src=>src.startsWith(location.origin))")) {
      assert.ok(!(await (await globalThis.fetch(asset)).text()).includes(secret));
    }
    const tutorLink = await evaluate("[...document.querySelectorAll('main a')].find(a=>a.textContent.trim()==='Open AI Tutor for practice').getAttribute('href')");
    assert.equal(tutorLink, "/account/student/ai-tutor");
    await click("main a", "Open AI Tutor for practice");
    await waitText("h1", "AI Tutor");
    assert.ok(await evaluate("!location.search && !location.hash"));

    await useSession(admin);
    await command("Page.navigate", { url: origin + "/account/administrator/students" });
    await waitText("main", "Manage learning resources");
    await click("main a", "Manage learning resources");
    await waitText("h1", "Learning resources");
    await waitFor(() => evaluate("Array.from(document.querySelector('main select')?.options ?? []).some(o=>o.value===" + JSON.stringify(subject) + ")"), "catalog subject");
    await evaluate("(() => {const s=document.querySelector('main select');s.value=" + JSON.stringify(subject) + ";s.dispatchEvent(new Event('change',{bubbles:true}));})()");
    await waitText("main", "Illustrative revised reference");
    await audit();
  });
}

