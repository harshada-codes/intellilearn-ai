import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import process from "node:process";
import { secret, sql } from "../authentication/fixtures.mjs";
import { BrowserSession, dayOffset, literal, localDate, login } from "../institutional/fixtures.mjs";

const version = "fr05-software-test";
const regime = "fixture-regime";
const endpoint = "/api/predictions";
const models = endpoint + "/models";
const namespace = "intellilearn_prediction";
const assessmentMap = Object.fromEntries(Array.from({ length: 4 }, (_, index) => [
  `fixture-sitting-0${index + 1}`, { slot: `assessment-${index + 1}`, kind: "internal", sourceType: "Verified fixture type" },
]));
const slots = Object.fromEntries(Object.values(assessmentMap).map(({ slot, kind }) => [slot, kind]));
const policy = { minimumScored: 1, useAttendance: true, priorSgpaScale: null };

export async function isolatePredictionTransport(t) {
  const oldUrl = process.env.INTELLILEARN_ML_URL;
  const oldToken = process.env.INTELLILEARN_ML_TOKEN;
  const token = randomBytes(32).toString("hex");
  let online = true;
  const server = createServer((request, response) => {
    if (!online) { request.socket.destroy(); return; }
    if (request.headers.authorization !== "Bearer " + token || request.method !== "GET" || request.url !== `/v1/models/${version}`) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      // This fixture tests the metadata boundary only and is never eligible for activation.
      manifest: { version, scope: { branch: "COMP", semester: 1, subject: "FR02-SUBJECT", regime },
        featureSchema: 1, target: "final_subject_mark", policy, slots, dataset: { kind: "software_test", source: "Isolated fixture" },
        evaluation: {}, algorithm: "linear", gates: null },
      manifestSha256: "a".repeat(64), operationalEligible: false,
    }));
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  process.env.INTELLILEARN_ML_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.INTELLILEARN_ML_TOKEN = token;
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
    for (const [name, value] of [["INTELLILEARN_ML_URL", oldUrl], ["INTELLILEARN_ML_TOKEN", oldToken]]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  return { disconnect: () => { online = false; } };
}

export async function verifyPredictionApplication({
  adminBrowser, teacherBrowser, studentBrowser, peerBrowser, studentRaw, placement, recruiter, pending, suspended,
  registration, peerRegistration, division, topic, absence, predictionTransport,
}) {
  const query = (id) => `${endpoint}?registrationId=${id}`;
  const model = (action, fields, status = 200) => adminBrowser.json(models, status, {
    body: { action, reference: "Verified isolated fixture", requestId: randomUUID(), ...fields },
  });
  assert.equal(sql(`select count(*) from pg_class where relnamespace='${namespace}'::regnamespace and relkind='r' and relrowsecurity;`), "3");
  assert.equal(sql(`select count(*) from pg_class where relnamespace='${namespace}'::regnamespace and relkind='r'
    and (has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE'));`), "0");
  assert.ok((await studentRaw.rpc("prediction_student", { p_actor: randomUUID(), p_session: randomUUID(), p_registration: peerRegistration })).error);

  await new BrowserSession().json(endpoint, 401);
  for (const account of [placement, recruiter, pending, suspended]) {
    await (await login(account.credentials)).json(endpoint, 403);
  }
  await teacherBrowser.json(query(registration), 403);
  await adminBrowser.json(query(registration), 403);
  await studentBrowser.json(models, 403, { body: {} });
  assert.equal((await peerBrowser.json(query(registration), 404)).code, (await peerBrowser.json(query(randomUUID()), 404)).code);
  await peerBrowser.json(endpoint, 404, { body: { registrationId: registration, requestId: randomUUID() } });
  await studentBrowser.json(query("invalid"), 400);
  await studentBrowser.json(query(registration) + "&registrationId=" + peerRegistration, 400);
  await studentBrowser.json(endpoint, 400, { body: { registrationId: registration, requestId: randomUUID(), estimate: 42 } });
  await studentBrowser.json(endpoint, 403, { body: { registrationId: registration, requestId: randomUUID() }, requestOrigin: "http://127.0.0.1:1" });
  assert.deepEqual(await studentBrowser.json(query(registration), 200), {
    status: "model_unavailable", cutoff: null, modelAvailable: false, history: [],
  });

  const { id: window } = await model("window", {
    divisionId: division, subjectId: topic, regime, policy, assessmentMap,
    cutoff: `${dayOffset(localDate(), 1)}T12:00`, closesAt: `${dayOffset(localDate(), 2)}T12:00`,
  });
  assert.equal((await studentBrowser.json(query(registration), 200)).status, "window_not_open");
  // Shift only the isolated window and its release boundaries to exercise exact cutoff predicates.
  sql(`update ${namespace}.prediction_windows set cutoff=(select released_at from public.academic_records where id=${literal(absence)}) - interval '1 microsecond'
    where id=${literal(window)};`);
  const snapshot = () => JSON.parse(sql(`select ${namespace}.inputs(${literal(registration)},${literal(window)});`));
  const before = snapshot();
  assert.equal(before.observations.marks.find(({ slot }) => slot === "assessment-2").observation, "missing");
  sql(`update ${namespace}.prediction_windows set cutoff=clock_timestamp(), policy=jsonb_set(policy,'{minimumScored}','2') where id=${literal(window)};`);
  assert.equal((await studentBrowser.json(query(registration), 200)).status, "insufficient_data");
  sql(`update ${namespace}.prediction_windows set policy=jsonb_set(policy,'{minimumScored}','1') where id=${literal(window)};`);
  const initial = snapshot();
  assert.equal(initial.observations.marks.find(({ slot }) => slot === "assessment-1").obtained, 0);
  assert.equal(initial.observations.marks.find(({ slot }) => slot === "assessment-2").observation, "absent");
  assert.equal(initial.observations.marks.find(({ slot }) => slot === "assessment-3").observation, "unavailable");
  assert.deepEqual(initial.observations.attendance.map(({ attended, expected }) => [attended, expected]).sort(), [[0, 0], [0, 2], [1, 3]]);
  assert.equal(initial.observations.prior, null);
  sql(`update ${namespace}.prediction_windows set assessment_map=jsonb_set(assessment_map,'{fixture-sitting-01,sourceType}','"Incompatible fixture type"') where id=${literal(window)};`);
  assert.equal((await studentBrowser.json(query(registration), 200)).status, "incompatible_inputs");
  sql(`update ${namespace}.prediction_windows set assessment_map=${literal(JSON.stringify(assessmentMap))} where id=${literal(window)};`);
  assert.equal((await studentBrowser.json(endpoint, 200, { body: { registrationId: registration, requestId: randomUUID() } })).status, "model_unavailable");
  assert.equal(sql(`select count(*) from ${namespace}.performance_predictions;`), "0");

  const { id: modelId } = await model("stage", { modelVersion: version });
  assert.equal((await model("activate", { modelVersion: version }, 409)).code, "model_ineligible");
  assert.equal(sql(`select count(*) from ${namespace}.ml_model_versions where state='active';`), "0");
  assert.throws(() => sql(`update ${namespace}.ml_model_versions set state='active' where id=${literal(modelId)};`));
  assert.equal(sql(`select count(*) from intellilearn_accounts.audit_logs where action='prediction_stage' and target_id=${literal(modelId)};`), "1");
  const adminPage = await adminBrowser.request("/account/administrator/prediction-models");
  const adminHtml = await adminPage.text();
  assert.ok(adminHtml.includes("Software test fixture"), "The Administrator sees the staged fixture classification.");
  assert.ok(!/Activate this version|manifestSha256/.test(adminHtml));
  assert.ok(!adminHtml.includes(secret) && !adminHtml.includes(process.env.INTELLILEARN_ML_TOKEN));

  // Exercise the history projection directly with an isolated software row. No inference or activation is involved.
  const predictionId = sql(`insert into ${namespace}.performance_predictions
    (registration_id, window_id, model_id, request_id, cutoff, feature_schema, estimate, factors, input_digest, input_revisions)
    values (${literal(registration)},${literal(window)},${literal(modelId)},${literal(randomUUID())},
      ${literal(initial.cutoff)},1,42,'{}',${literal(initial.inputDigest)},${literal(JSON.stringify(initial.inputRevisions))}) returning id;`);
  const { history } = await studentBrowser.json(query(registration), 200);
  assert.deepEqual(history.map(({ id, estimate, version: servedVersion }) => [id, estimate, servedVersion]), [[predictionId, 42, version]]);
  assert.ok(!Object.hasOwn(history[0], "input_revisions"));
  await peerBrowser.json(query(registration), 404);
  await adminBrowser.json("/api/academics/administrator/mark_correct", 200, { body: {
    target: absence, expectedRevision: 2, verified: true, sourceReference: "Isolated correction", reason: "Isolated correction",
    observation: "unavailable", requestId: randomUUID(),
  } });
  const superseded = await studentBrowser.json(query(registration), 200);
  assert.equal(superseded.status, "snapshot_changed");
  assert.equal(superseded.history[0].estimate, null);
  assert.equal(sql(`select estimate from ${namespace}.performance_predictions where id=${literal(predictionId)};`), "42");
  predictionTransport.disconnect();
  assert.equal((await model("stage", { modelVersion: version }, 503)).code, "predictions_unavailable");
}
