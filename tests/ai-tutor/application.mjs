import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { client, origin, secret, sql } from "../authentication/fixtures.mjs";
import { withBrowser } from "../institutional/browser.mjs";
import { BrowserSession, dayOffset, fixtureAccount, literal, localDate, login, rawSession, startApplication } from "../institutional/fixtures.mjs";

const { URL, fetch } = globalThis;

const endpoint = "/api/ai-tutor/conversations";
const contextUrl = "/api/ai-tutor/context";
const pageUrl = "/account/student/ai-tutor";
const workdir = process.env.INTELLILEARN_TEST_WORKDIR;
const capturePath = join(workdir, "tutor-provider.ndjson");
const fixtureKey = "local-test-only-" + randomUUID();
const axe = readFileSync(new URL("../../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const captures = () => existsSync(capturePath) ? readFileSync(capturePath, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse) : [];

function insert(table, fields) {
  return sql("insert into " + table + "(" + Object.keys(fields).join(",") + ") values (" +
    Object.values(fields).map(literal).join(",") + ") returning id;");
}

function request(text, action = "ask", context = { mode: "general" }) {
  return { text, action, context, requestId: randomUUID() };
}

function send(browser, id, body, status = 201) {
  return browser.json(endpoint + "/" + id + "/messages", status, { body });
}

function makeConversation(browser, requestId = randomUUID()) {
  return browser.json(endpoint, 201, { body: { requestId } });
}

function ageAttempts(student) {
  sql("update intellilearn_tutor.request_receipts set created_at = now() - interval '2 days' where student_id=" + literal(student.id) + ";");
}

test("FR-07 isolated application and Gemini SDK test transport", { timeout: 360_000 }, async (t) => {
  const [student, peer, teacher, admin, recruiter, placement, unlisted] = await Promise.all([
    fixtureAccount("Tutor Student", "student"), fixtureAccount("Tutor Peer", "student"),
    fixtureAccount("Tutor Teacher", "teacher"), fixtureAccount("Tutor Admin", "administrator"),
    fixtureAccount("Tutor Recruiter", "recruiter"), fixtureAccount("Tutor Placement", "placement_officer"),
    fixtureAccount("Tutor Outside pilot", "student"),
  ]);
  process.env.INTELLILEARN_TUTOR_TIMEOUT_MS = "8000";
  process.env.INTELLILEARN_TUTOR_REQUESTS_PER_MINUTE = "3";
  process.env.INTELLILEARN_TUTOR_REQUESTS_PER_DAY = "30";
  process.env.INTELLILEARN_TUTOR_OUTPUT_TOKENS = "2048";
  process.env.GEMINI_TUTOR_MODEL = "gemini-3.5-flash-lite";
  process.env.NODE_OPTIONS = "--import " + new URL("./gemini.fixture.mjs", import.meta.url).href;

  await t.test("Disabled academic context and missing credentials fail closed", async (testContext) => {
    process.env.INTELLILEARN_TUTOR_PROVIDER_TIER = "free-demo";
    process.env.INTELLILEARN_TUTOR_ACADEMIC_CONTEXT = "authorized-paid";
    process.env.GEMINI_API_KEY = " ";
    await startApplication(testContext);
    const adminBrowser = await login(admin.credentials);
    for (const account of [student, peer]) {
      await adminBrowser.json("/api/auth/tutor-grant", 200, { body: { target: account.id, confirmed: true } });
    }
    const browser = await login(student.credentials);
    assert.deepEqual(await browser.json(contextUrl, 200), { enabled: false, subjects: [] });
    const { id } = await makeConversation(browser);
    assert.equal((await send(browser, id, request("Explain binary search."), 503)).code, "provider_setup");
    assert.equal((await browser.json(endpoint + "/" + id, 200)).messages.length, 0);
    assert.equal(captures().length, 0);
  });

  process.env.INTELLILEARN_TUTOR_PROVIDER_TIER = "paid-approved";
  process.env.GEMINI_API_KEY = fixtureKey;
  await startApplication(t, { skipBuild: true });
  const [browser, peerBrowser, teacherBrowser, adminBrowser, recruiterBrowser, placementBrowser, unlistedBrowser] = await Promise.all(
    [student, peer, teacher, admin, recruiter, placement, unlisted].map(({ credentials }) => login(credentials)),
  );

  const now = localDate();
  const date = dayOffset(now, -1);
  const last = dayOffset(now, 20);
  const branch = sql("select id from public.branches where code='COMP';");
  const semester = sql("select id from public.semesters where number=1;");
  const academicYear = insert("public.academic_years", { name: "Tutor fixture year", starts_on: date, ends_on: last });
  const division = insert("public.divisions", { academic_year_id: academicYear, branch_id: branch, semester_id: semester, label: "A" });
  const subject = insert("public.subjects", { branch_id: branch, semester_id: semester, code: "FIX-TUTOR", name: "Algorithms" });
  const profile = insert("public.student_profiles", { user_id: student.id, enrollment_number: "001-TUTOR-ENROLLMENT" });
  const enrollment = insert("public.student_enrollments", { student_id: profile, division_id: division, starts_on: date, ends_before: last, roll_number: "987654" });
  const registration = insert("public.enrollment_subjects", { enrollment_id: enrollment, subject_id: subject });
  const subjectChoice = (includeWeakArea) => ({ mode: "subject", registrationId: registration, includeWeakArea });

  let conversation;
  await t.test("API authorization, ownership, replay, rename and RLS", async () => {
    await new BrowserSession().json(endpoint, 401);
    for (const other of [teacherBrowser, adminBrowser, recruiterBrowser, placementBrowser, unlistedBrowser]) {
      await other.json(endpoint, 403);
      await other.json(endpoint, 403, { body: { requestId: randomUUID() } });
    }
    const { scoped } = await rawSession(student.credentials);
    assert.ok((await scoped.rpc("ai_tutor_operation", {
      p_actor: student.id, p_session: randomUUID(), p_operation: "list", p_conversation: student.id, p_input: {},
    })).error);
    assert.equal(sql("select count(*) from pg_class c where relnamespace='intellilearn_tutor'::regnamespace and relkind='r' and relrowsecurity and not has_table_privilege('authenticated',c.oid,'SELECT');"), "4");
    const requestId = randomUUID();
    conversation = await makeConversation(browser, requestId);
    assert.equal((await browser.json(endpoint, 200, { body: { requestId } })).id, conversation.id);
    assert.equal((await browser.json(endpoint, 409, { body: { requestId, title: "Different title" } })).code, "request_conflict");
    const path = endpoint + "/" + conversation.id;
    assert.equal((await browser.json(path, 200, { method: "PATCH", body: { title: "Algorithms review" } })).title, "Algorithms review");
    await browser.json(path, 403, { method: "PATCH", body: { title: "Wrong origin" }, requestOrigin: "http://127.0.0.1:1" });
    await peerBrowser.json(path, 404);
    await peerBrowser.json(path, 404, { method: "PATCH", body: { title: "Peer attempt" } });
    await peerBrowser.json(path, 404, { method: "DELETE" });
    await send(peerBrowser, conversation.id, request("Which topic is this?"), 404);
  });

  await t.test("Generation, duplicate protection, follow-up, privacy and selected context", async () => {
    const id = conversation.id;
    const first = request("Explain binary search.", "explain");
    const result = await send(browser, id, first);
    assert.match(result.assistantMessage.content, /Fixture concept/);
    assert.equal(result.assistantMessage.modelVersion, "gemini-3.5-flash-lite-fixture");
    assert.equal((await send(browser, id, first, 200)).assistantMessage.id, result.assistantMessage.id);
    assert.equal((await send(browser, id, { ...first, text: "Changed question" }, 409)).code, "request_conflict");
    assert.equal(captures().filter(({ path }) => path.endsWith(":generateContent")).length, 1);
    const follow = "Give a follow-up example.";
    await send(browser, id, request(follow, "notes"));
    const followPayload = captures().find(({ question, path }) => question === follow && path.endsWith(":generateContent")).body;
    assert.deepEqual(followPayload.contents.map(({ role }) => role), ["user", "model", "user"]);
    assert.equal(followPayload.generationConfig.maxOutputTokens, 2048);
    assert.match(followPayload.systemInstruction.parts[0].text, /revision notes/);

    assert.equal((await send(browser, id, request("x".repeat(4001)), 400)).code, "invalid_input");
    await send(browser, id, request("x".repeat(30_000)), 413);
    await send(browser, id, request("Invalid \ud800"), 400);
    for (const privatePrompt of ["Email demo@example.test", "Roll number: 987654", "ID 001-TUTOR-ENROLLMENT",
      "Fixture Tutor Student asked this", "Look up " + registration]) {
      assert.equal((await send(browser, id, request(privatePrompt), 422)).code, "private_information");
    }
    const { subjects } = await browser.json(contextUrl, 200);
    assert.deepEqual(subjects, [{ registrationId: registration, semester: 1, subject: "Algorithms", guidance: "unavailable" }]);
    await send(browser, id, request("Give subject practice questions.", "practice", subjectChoice(false)));
    const scoped = captures().find(({ question, path }) => question === "Give subject practice questions." && path.endsWith(":generateContent"));
    assert.deepEqual(JSON.parse(scoped.body.contents.at(-1).parts[0].text).academic, { subject: "Algorithms", semester: 1 });
    assert.equal(scoped.body.contents.length, 1);
    assert.equal((await send(browser, id, request("Explain queues."), 429)).code, "tutor_rate_limit");
    ageAttempts(student);
    const fallback = await send(browser, id, request("Explain queues.", "ask", subjectChoice(true)));
    assert.equal(fallback.contextUsed, "general");
    const general = captures().find(({ question, path }) => question === "Explain queues." && path.endsWith(":generateContent"));
    assert.ok(!JSON.stringify(general.body).includes("Give subject practice questions."));
    assert.ok(!JSON.parse(general.body.contents.at(-1).parts[0].text).academic);

    const assignment = insert("public.teacher_assignments", {
      teacher_id: teacher.id, subject_id: subject, division_id: division, academic_year_id: academicYear,
      branch_id: branch, semester_id: semester, active: true,
    });
    const evidence = { verified: true, sourceReference: "Tutor test source" };
    const academic = (actor, role, action, input, status = 201) => actor.json("/api/academics/" + role + "/" + action, status, {
      body: { ...evidence, requestId: randomUUID(), ...input },
    });
    const assessment = (await academic(adminBrowser, "administrator", "assessment_create", {
      divisionId: division, subjectId: subject, assessmentKey: "tutor-fixture", assessmentType: "Internal", title: "Tutor benchmark",
      assessedOn: now, maximumMarks: "50",
    })).id;
    const mark = (await academic(teacherBrowser, "teacher", "mark_enter", {
      assignmentId: assignment, target: registration, assessmentId: assessment, observation: "scored", obtainedMarks: "0",
    })).id;
    await academic(adminBrowser, "administrator", "mark_release", { target: mark, expectedRevision: 1 }, 200);
    await adminBrowser.json("/api/weak-areas/targets", 201, { body: {
      ...evidence, action: "create", requestId: randomUUID(), divisionId: division, subjectId: subject,
      assessmentId: assessment, assessmentRevision: 1, targetKind: "learning_target", targetPercent: "60", effectiveFrom: null,
    } });
    const weak = await send(browser, id, request("Revise time complexity.", "explain", subjectChoice(true)));
    assert.equal(weak.contextUsed, "weak");
    const sent = captures().find(({ question, path }) => question === "Revise time complexity." && path.endsWith(":generateContent"));
    assert.deepEqual(JSON.parse(sent.body.contents.at(-1).parts[0].text).academic, {
      subject: "Algorithms", semester: 1, revision: "Start with foundational revision",
    });
    for (const excluded of [registration, student.id, student.credentials.email, "Fixture Tutor Student", "001-TUTOR-ENROLLMENT", "987654", "Tutor benchmark", "observedPercent", "targetPercent"]) {
      assert.ok(!JSON.stringify(captures()).includes(excluded));
    }
  });

  await t.test("Provider failures remain failures and concurrent sends share one Student lease", async () => {
    const id = conversation.id;
    for (const [trigger, code, status] of [
      ["invalid key", "provider_credentials", 503], ["missing model", "provider_model", 503],
      ["quota", "provider_quota", 429], ["outage", "provider_unavailable", 503],
      ["blocked", "provider_blocked", 422], ["bad output", "provider_output", 502],
      ["long output", "provider_output", 502], ["large prompt", "prompt_budget", 400],
      ["timeout", "provider_timeout", 504],
    ]) {
      ageAttempts(student);
      const body = request("Explain fixture " + trigger + ".");
      assert.equal((await send(browser, id, body, status)).code, code);
      assert.equal((await send(browser, id, body, status)).code, code);
      const latest = (await browser.json(endpoint + "/" + id, 200)).messages.at(-1);
      assert.equal(latest.content, null);
      assert.equal(latest.errorCode, code);
    }
    ageAttempts(student);
    const second = await makeConversation(browser);
    const body = request("Explain fixture hold.");
    const held = send(browser, id, body);
    try {
      for (let index = 0; index < 70 && !captures().some(({ question, path }) =>
        question === body.text && path.endsWith(":generateContent")); index++) await setTimeout(60);
      assert.equal((await send(browser, id, body, 202)).assistantMessage.status, "pending");
      assert.equal((await send(browser, second.id, request("A concurrent question."), 409)).code, "generation_pending");
    } finally {
      writeFileSync(join(workdir, "tutor-release"), "");
      await held;
    }
    const current = await browser.json(endpoint + "/" + id, 200);
    assert.ok(current.nextCursor);
    const older = await browser.json(endpoint + "/" + id + "?cursor=" + current.nextCursor, 200);
    assert.ok(older.messages.at(-1).turn < current.messages[0].turn);

    sql("update intellilearn_tutor.request_receipts set created_at=now()-interval '2 minutes' where operation='begin' and student_id=" + literal(student.id) + ";");
    sql("insert into intellilearn_tutor.request_receipts(student_id,request_id,operation,conversation_id,digest,created_at,expires_at) " +
      "select " + literal(student.id) + ",gen_random_uuid(),'begin'," + literal(id) + ",repeat('a',64),now()-interval '2 minutes',now()+interval '1 day' from generate_series(1,30);");
    assert.equal((await send(browser, id, request("Over daily limit"), 429)).code, "tutor_rate_limit");
    ageAttempts(student);
  });

  await t.test("Chromium conversation dialog, Markdown, mobile reflow, themes and credentials", async () => {
    await withBrowser(async ({ command, evaluate, waitText, waitFor, useSession }) => {
      await useSession(browser);
      await command("Page.navigate", { url: origin + pageUrl });
      await waitText("h1", "AI Tutor");
      const clickButton = (text) => evaluate("Array.from(document.querySelectorAll('button')).find(b => b.getClientRects().length && b.textContent.trim() === " +
        JSON.stringify(text) + ")?.click()");
      await clickButton("History");
      await waitFor(() => evaluate("!!document.querySelector('dialog[open]')"), "mobile history dialog");
      await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await waitFor(() => evaluate("!document.querySelector('dialog[open]')"), "Escape closes history");
      await clickButton("History");
      await clickButton("New conversation");
      await waitFor(() => evaluate("!document.querySelector('dialog[open]')"), "new conversation closes history");
      await waitFor(() => evaluate("[...document.querySelectorAll('main button')].some(button => button.textContent.trim() === 'Rename')"), "new conversation actions");
      await clickButton("History");
      await clickButton("Algorithms review");
      await waitText("main h2", "Algorithms review");
      await waitFor(() => evaluate("document.querySelectorAll('ol[aria-label=Messages] pre code').length > 0"), "safe fenced code");
      assert.equal(await evaluate("window.tutorScriptRan ?? false"), false);
      assert.equal(await evaluate("document.querySelectorAll('ol[aria-label=Messages] a, ol[aria-label=Messages] img, ol[aria-label=Messages] script').length"), 0);
      await clickButton("Generate Study Notes");
      assert.equal(await evaluate("document.activeElement.tagName"), "TEXTAREA");
      await evaluate("(() => { const el = document.querySelector('textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, 'Prepare linked list notes.'); el.dispatchEvent(new Event('input', { bubbles: true })); })()");
      await clickButton("Send");
      await waitFor(() => evaluate("document.querySelector('ol[aria-label=Messages]')?.textContent.includes('Prepare linked list notes.')"), "browser-generated turn");
      for (const [width, theme] of [[320, "light"], [390, "dark"], [834, "system"], [1440, "dark"]]) {
        await command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
        await evaluate("(() => { const input = document.querySelector('#workspace-account-controls').parentElement.querySelector('select'); input.value = " +
          JSON.stringify(theme) + "; input.dispatchEvent(new Event('change', { bubbles: true })); })()");
        await waitFor(() => evaluate("document.documentElement.dataset.theme === " + JSON.stringify(theme)), "theme");
        assert.ok(await evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"));
        await evaluate(axe);
        const issues = await evaluate("axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] }).then(r => r.violations.map(v => [v.id, v.nodes.map(n => n.target)]))");
        assert.deepEqual(issues, []);
      }
      const rawPage = await browser.request(pageUrl);
      assert.match(rawPage.headers.get("cache-control"), /no-store/);
      const rsc = await fetch(origin + pageUrl, { headers: {
        RSC: "1", Cookie: [...browser.cookies].map(([name, value]) => name + "=" + value).join("; "),
      } });
      assert.equal(rsc.status, 200);
      assert.match(rsc.headers.get("cache-control") ?? "", /no-store/);
      assert.match(rsc.headers.get("content-type") ?? "", /text\/x-component/);
      const all = [await rawPage.text(), await rsc.text()];
      const scripts = await evaluate("[...document.scripts].map(s => s.src).filter(s => s.startsWith(location.origin))");
      for (const script of scripts) all.push(await (await fetch(script)).text());
      assert.ok(all.every((body) => !body.includes(fixtureKey) && !body.includes(secret)));
    });
  });

  await t.test("Expiration, hard deletion, cron registration and suspended account denial", async () => {
    const expired = await makeConversation(peerBrowser);
    await send(peerBrowser, expired.id, request("What is an array?"));
    sql("update intellilearn_tutor.ai_conversations set expires_at=now()-interval '1 second' where id=" + literal(expired.id) + ";");
    await peerBrowser.json(endpoint + "/" + expired.id, 404);
    assert.ok(!(await peerBrowser.json(endpoint, 200)).items.some(({ id }) => id === expired.id));
    assert.equal(sql("select count(*) from cron.job where jobname='intellilearn-tutor-retention' and active;"), "1");
    const retentionJob = sql("select cron.schedule('intellilearn-tutor-retention-fixture','5 seconds','select intellilearn_tutor.purge_expired()');");
    try {
      let remaining = "2";
      for (let check = 0; check < 32 && remaining !== "0"; check++) {
        await setTimeout(300);
        remaining = sql("select count(*) from intellilearn_tutor.ai_messages where conversation_id=" + literal(expired.id) + ";");
      }
      assert.equal(remaining, "0", "The pg_cron worker must purge the expired transcript");
    } finally {
      sql("select cron.unschedule(" + Number(retentionJob) + ");");
    }
    const path = endpoint + "/" + conversation.id;
    assert.equal((await browser.request(path, { method: "DELETE" })).status, 204);
    await browser.json(path, 404);
    assert.equal(sql("select count(*) from intellilearn_tutor.ai_messages where conversation_id=" + literal(conversation.id) + ";"), "0");
    const { scoped } = await rawSession(peer.credentials);
    const { data: { claims } } = await scoped.auth.getClaims();
    const abandoned = await makeConversation(peerBrowser);
    const operator = (id, action, input) => client(secret).rpc("ai_tutor_operation", {
      p_actor: peer.id, p_session: claims.session_id, p_conversation: id, p_operation: action, p_input: input,
    });
    const reserve = (id, requestId) => operator(id, "begin", {
      requestId, digest: "e".repeat(64), model: "gemini-3.5-flash-lite", text: "What are graphs?",
      contextUsed: "general", contextScope: "general", perMinute: 3, perDay: 30, leaseSeconds: 30,
    });
    const finish = (id, requestId) => operator(id, "finish", { requestId, status: "completed", content: "Fixture output" });
    const oldRequest = randomUUID();
    assert.equal((await reserve(abandoned.id, oldRequest)).error, null);
    for (const table of ["ai_messages", "request_receipts"]) {
      sql("update intellilearn_tutor." + table + " set lease_until=now()-interval '1 second' where request_id=" + literal(oldRequest) +
        (table === "ai_messages" ? " and role='assistant';" : ";"));
    }
    const recovered = await peerBrowser.json(endpoint + "/" + abandoned.id, 200);
    assert.equal(recovered.messages.at(-1).errorCode, "provider_timeout");
    assert.equal((await finish(abandoned.id, oldRequest)).error?.message, "generation_expired");

    const laterRequest = randomUUID();
    assert.equal((await reserve(abandoned.id, laterRequest)).error, null);
    assert.equal((await peerBrowser.request(endpoint + "/" + abandoned.id, { method: "DELETE" })).status, 204);
    assert.equal((await finish(abandoned.id, laterRequest)).error?.code, "P0002");
    assert.equal(sql("select count(*) from intellilearn_tutor.ai_messages where conversation_id=" + literal(abandoned.id) + ";"), "0");
    await scoped.auth.signOut({ scope: "global" });
    await peerBrowser.json(endpoint, 401);
    sql("update public.profiles set account_status='suspended' where id=" + literal(student.id) + ";");
    await browser.json(endpoint, 403);
  });
});
