import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { test } from "node:test";
import { client, origin, secret, sql } from "../authentication/fixtures.mjs";
import { withBrowser } from "../institutional/browser.mjs";
import { BrowserSession, fixtureAccount, login, rawSession, startApplication } from "../institutional/fixtures.mjs";

const tutor = "/api/ai-tutor";
const accounts = "/account/administrator/accounts";
const page = "/account/student/ai-tutor";
const grant = "/api/auth/tutor-grant";
const revoke = "/api/auth/tutor-revoke";

test("Administrator-managed adult Tutor eligibility", { timeout: 150_000 }, async (t) => {
  process.env.GEMINI_API_KEY = " ";
  process.env.INTELLILEARN_TUTOR_PROVIDER_TIER = "free-demo";
  process.env.INTELLILEARN_TUTOR_ACADEMIC_CONTEXT = "authorized-paid";
  const [admin, first, second, teacher, pending, suspended, unconfirmed] = await Promise.all([
    fixtureAccount("Tutor eligibility admin", "administrator"),
    fixtureAccount("Tutor eligibility first", "student"),
    fixtureAccount("Tutor eligibility second", "student"),
    fixtureAccount("Tutor eligibility teacher", "teacher"),
    fixtureAccount("Tutor eligibility pending", "student", "pending"),
    fixtureAccount("Tutor eligibility suspended", "student", "suspended"),
    fixtureAccount("Tutor eligibility unconfirmed", "student", "active", false),
  ]);
  // An obsolete process setting must not authorize anybody.
  process.env.INTELLILEARN_TUTOR_ALLOWED_STUDENTS = second.id;
  await startApplication(t);
  const [adminBrowser, owner, other, teacherBrowser] = await Promise.all(
    [admin, first, second, teacher].map(({ credentials }) => login(credentials)),
  );
  const body = (target, confirmed = true) => ({ body: { target: target.id, confirmed } });
  const created = () => ({ body: { requestId: randomUUID(), title: "Private fixture chat" } });

  await new BrowserSession().json(grant, 401, body(first));
  await owner.json(grant, 403, body(first));
  await teacherBrowser.json(grant, 403, body(first));
  await adminBrowser.json(grant, 403, { ...body(first), requestOrigin: "http://127.0.0.1:1" });
  await adminBrowser.json(grant, 400, body(first, false));
  for (const account of [teacher, pending, suspended, unconfirmed]) {
    assert.equal((await adminBrowser.json(grant, 409, body(account))).code, "ineligible_student_account");
  }
  assert.equal((await owner.json(tutor + "/context", 403)).code, "pilot_access");
  assert.equal((await other.json(tutor + "/conversations", 403)).code, "pilot_access");
  assert.equal((await other.json(tutor + "/conversations", 403, created())).code, "pilot_access");
  assert.match(await (await owner.request(page)).text(), /available to approved adult pilot accounts/);

  await withBrowser(async ({ command, evaluate, useSession, waitText, waitFor }) => {
    await useSession(adminBrowser);
    await command("Page.navigate", { url: origin + accounts });
    await waitText("h1", "Manage accounts");
    const accountRow = "[...document.querySelectorAll('main tr')].find(row => row.textContent.includes('Fixture Tutor eligibility first'))";
    await evaluate(accountRow + ".querySelector('summary').click()");
    await waitFor(() => evaluate(accountRow + ".querySelector('details').open"), "account review is open");
    await evaluate("(() => { const form = " + accountRow + ".querySelector('form[action$=tutor-grant]');" +
      "form.querySelector('input[type=checkbox]').click(); form.querySelector('button').click(); })()");
    await waitText("main [role=status]", "AI Tutor access granted.");
    assert.equal(await evaluate(accountRow + ".textContent.includes('Tutor approved')"), true);
  });

  assert.deepEqual(await owner.json(tutor + "/context", 200), { enabled: false, subjects: [] });
  assert.match(await (await owner.request(page)).text(), /Ask an Academic Question/);
  assert.equal((await other.json(tutor + "/conversations", 403)).code, "pilot_access");
  const chat = await owner.json(tutor + "/conversations", 201, created());
  const path = tutor + "/conversations/" + chat.id;
  await adminBrowser.json(path, 403);
  await adminBrowser.json(grant, 200, body(second));
  await other.json(path, 404);
  await adminBrowser.json(revoke, 400, body(first, false));
  await adminBrowser.json(revoke, 200, body(first));
  await owner.json(path, 403);
  await owner.json(tutor + "/context", 403);
  await owner.json(tutor + "/conversations", 403, created());
  await adminBrowser.json(grant, 200, body(first));
  assert.deepEqual((await owner.json(path, 200)).conversation, chat);

  const { scoped } = await rawSession(first.credentials);
  const { data: { claims } } = await scoped.auth.getClaims();
  const args = { p_actor: first.id, p_session: claims.session_id, p_action: "grant", p_targets: [second.id], p_confirmed: true };
  assert.ok((await scoped.rpc("ai_tutor_eligibility", args)).error);
  assert.equal((await client(secret).rpc("ai_tutor_eligibility", args)).error?.code, "42501");
  assert.equal(sql("select relrowsecurity and not has_table_privilege('authenticated',oid,'SELECT') from pg_class where oid='intellilearn_tutor.eligibility'::regclass;"), "t");
  assert.equal(sql("select has_function_privilege('service_role','intellilearn_tutor.operate(uuid,uuid,text,uuid,jsonb)','execute');"), "f");
  assert.equal(sql("select count(*) from intellilearn_tutor.ai_messages;"), "0");
});
