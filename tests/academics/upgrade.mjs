import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { basename, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { client, project, secret, sql } from "../authentication/fixtures.mjs";
import { bootstrapAdministrator, dayOffset, fixtureAccount, literal, localDate, rawSession } from "../institutional/fixtures.mjs";

const predictionUpgrade = process.env.INTELLILEARN_TEST_PREDICTION_UPGRADE === "1";
const learningUpgrade = process.env.INTELLILEARN_TEST_LEARNING_UPGRADE === "1";
const tutorUpgrade = process.env.INTELLILEARN_TEST_TUTOR_UPGRADE === "1";
const hasExistingTarget = learningUpgrade || tutorUpgrade;
const weakAreaUpgrade = process.env.INTELLILEARN_TEST_WEAK_AREA_UPGRADE === "1" || hasExistingTarget;
const milestone = learningUpgrade ? "FR-04" : tutorUpgrade ? "FR-07" : weakAreaUpgrade ? "FR-06" : predictionUpgrade ? "FR-05" : "FR-02";
const migration = learningUpgrade ? "20261208101428_personalized_learning.sql" : tutorUpgrade ? "20261207181309_ai_tutor.sql" : weakAreaUpgrade ? "20261207173653_weak_area_detection.sql" :
  predictionUpgrade ? "20261206090233_performance_prediction.sql" : "20261205182400_student_academic_profile.sql";
const beforeVersionCount = learningUpgrade ? 8 : tutorUpgrade ? 7 : weakAreaUpgrade ? 6 : predictionUpgrade ? 5 : 4;

test(`${milestone} upgrade preserves the active Administrator and existing records`, { timeout: 120_000 }, async () => {
  assert.equal(sql("select count(*) from supabase_migrations.schema_migrations;"), String(beforeVersionCount));
  const admin = await bootstrapAdministrator(async ({ credentials, code }) => {
    const scoped = client();
    assert.equal((await scoped.auth.verifyOtp({ email: credentials.email, token: code, type: "signup" })).error, null);
    assert.equal((await scoped.auth.updateUser({ password: credentials.password })).error, null);
    const { data, error } = await scoped.auth.getClaims();
    assert.equal(error, null);
    assert.equal((await client(secret).rpc("auth_finish_setup", {
      p_user: data.claims.sub, p_session: data.claims.session_id,
    })).error, null);
    assert.equal((await scoped.auth.signOut({ scope: "global" })).error, null);
  });
  const teacher = await fixtureAccount("FR02 upgrade teacher", "teacher");
  const scoped = (await rawSession(admin.credentials)).scoped;
  const { data, error } = await scoped.auth.getClaims();
  assert.equal(error, null);
  const date = localDate();
  const source = "FR-02 isolated upgrade verification";
  const branch = sql("select id from public.branches where code='COMP';");
  const semester = sql("select id from public.semesters where number=1;");
  async function institution(action, input, target) {
    const result = await client(secret).rpc("institution_change", {
      p_actor: admin.id, p_session: data.claims.session_id, p_action: action,
      p_request: globalThis.crypto.randomUUID(), p_input: { verified: true, sourceReference: source, ...input }, p_target: target,
    });
    assert.equal(result.error, null);
    return result.data;
  }
  const session = await institution("session_created", { name: "Fixture FR-02 upgrade session", startsOn: date, endsOn: dayOffset(date, 20) });
  const division = await institution("division_created", { academicYearId: session, branchId: branch, semesterId: semester, label: "A" });
  const subject = await institution("subject_created", { branchId: branch, semesterId: semester, code: "FIX-UPGRADE", name: "Fixture pre-upgrade subject" });
  const assignment = await institution("assignment_created", { teacherId: teacher.id, divisionId: division, subjectId: subject });

  if (predictionUpgrade || weakAreaUpgrade) {
    await institution("assignment_activated", {
      confirmed: true, expectedUpdatedAt: sql("select updated_at from public.teacher_assignments where id=" + literal(assignment) + ";"),
    }, assignment);
    const student = await fixtureAccount("FR05 upgrade student", "student");
    const teacherSession = (await (await rawSession(teacher.credentials)).scoped.auth.getClaims()).data.claims.session_id;
    async function academics(action, target, input, teacherWrite = false) {
      const result = await client(secret).rpc("academics_change", {
        p_actor: teacherWrite ? teacher.id : admin.id,
        p_session: teacherWrite ? teacherSession : data.claims.session_id,
        p_action: action, p_target: target, p_request: globalThis.crypto.randomUUID(),
        p_input: { verified: true, sourceReference: source, ...input },
      });
      assert.equal(result.error, null);
      return result.data;
    }
    const profile = await academics("student_create", student.id, { enrollmentNumber: "FR05-isolated-upgrade" });
    const enrollment = await academics("enrollment_create", profile, { divisionId: division, startsOn: date, endsBefore: dayOffset(date, 10) });
    const registration = await academics("registration_create", enrollment, { subjectId: subject });
    const assessment = await academics("assessment_create", null, {
      divisionId: division, subjectId: subject, assessmentKey: "upgrade", assessmentType: "Internal", title: "Upgrade fixture", assessedOn: date, maximumMarks: "50",
    });
    const mark = await academics("mark_enter", registration, { assignmentId: assignment, assessmentId: assessment, observation: "scored", obtainedMarks: "0" }, true);
    await academics("mark_release", mark, { expectedRevision: 1 });
    const attendance = await academics("attendance_enter", registration, { assignmentId: assignment, attendedOn: date, attendedSessions: 0, totalSessions: 2 }, true);
    await academics("attendance_release", attendance, { expectedRevision: 1 });
    const outcome = await academics("result_create", enrollment, { publishedOn: date, sgpa: "5.25", sgpaScaleMax: "10" });
    await academics("result_release", outcome, { expectedRevision: 1 });
    if (hasExistingTarget) {
      const target = await client(secret).rpc("weak_area_target_change", {
        p_actor: admin.id, p_session: data.claims.session_id, p_action: "create",
        p_request: globalThis.crypto.randomUUID(), p_input: {
          divisionId: division, subjectId: subject, assessmentId: assessment, assessmentRevision: 1,
          targetKind: "learning_target", targetPercent: "60", verified: true, sourceReference: source, effectiveFrom: null,
        },
      });
      assert.equal(target.error, null);
    }
    if (learningUpgrade) {
      const studentSession = (await (await rawSession(student.credentials)).scoped.auth.getClaims()).data.claims.session_id;
      const turnRequest = globalThis.crypto.randomUUID();
      const call = async (operation, conversation, input) => {
        const result = await client(secret).rpc("ai_tutor_operation", {
          p_actor: student.id, p_session: studentSession, p_operation: operation, p_conversation: conversation, p_input: input,
        });
        assert.equal(result.error, null);
        return result.data;
      };
      const existingTutor = await call("create", student.id, {
        requestId: globalThis.crypto.randomUUID(), digest: "a".repeat(64), title: "Illustrative pre-FR-04 conversation",
      });
      sql("insert into intellilearn_tutor.ai_messages(conversation_id,request_id,turn,role,status,content,created_at,updated_at,context_used,context_scope) values (" +
        [existingTutor.conversation.id, turnRequest].map(literal).join(",") +
        ",1,'user','completed','Illustrative question',now(),now(),'general','general');");
    }
    if (weakAreaUpgrade) {
      // Isolated historical rows exercise migration preservation without activating an FR-05 model.
      const prefix = "intellilearn_prediction.";
      const window = sql("insert into " + prefix + "prediction_windows(division_id,subject_id,regime,cutoff,closes_at,assessment_map,policy,source_reference) values (" +
        literal(division) + "," + literal(subject) + ",'fixture',now(),now()+interval '1 day','{}','{}','Isolated upgrade source') returning id;");
      const model = sql("insert into " + prefix + "ml_model_versions(version,subject_id,regime,feature_schema,manifest_sha256,manifest,dataset_kind) values (" +
        "'fr06-upgrade-fixture'," + literal(subject) + ",'fixture',1,repeat('a',64),'{}','software_test') returning id;");
      sql("insert into " + prefix + "performance_predictions(registration_id,window_id,model_id,request_id,cutoff,feature_schema,estimate,factors,input_digest,input_revisions) values (" +
        [registration, window, model].map(literal).join(",") + ",gen_random_uuid(),now(),1,0,'{}',repeat('b',64),'{}');");
    }
  }

  const existing = [
    ["auth.users", "jsonb_build_array(id, email_confirmed_at, updated_at)"],
    ...["profiles", "roles", "user_roles", "academic_years", "branches", "semesters", "divisions", "subjects", "teacher_assignments"]
      .map((table) => ["public." + table, "to_jsonb(r)"]),
    ...["onboarding", "audit_logs"].map((table) => ["intellilearn_accounts." + table, "to_jsonb(r)"]),
    ...((predictionUpgrade || weakAreaUpgrade) ? ["student_profiles", "student_enrollments", "enrollment_subjects", "assessments", "academic_records",
      "attendance_records", "enrollment_results"].map((table) => ["public." + table, "to_jsonb(r)"]) : []),
    ...(weakAreaUpgrade ? ["ml_model_versions", "performance_predictions", "prediction_windows"]
      .map((table) => ["intellilearn_prediction." + table, "to_jsonb(r)"]) : []),
    ...(hasExistingTarget ? [["intellilearn_weak_area.subject_targets", "to_jsonb(r)"]] : []),
    ...(learningUpgrade ? [["intellilearn_tutor.ai_conversations", "to_jsonb(r)"], ["intellilearn_tutor.ai_messages", "to_jsonb(r)"],
      ["intellilearn_tutor.request_receipts", "to_jsonb(r)", "student_id, request_id"]] : []),
  ];
  const snapshot = () => sql("select jsonb_build_array(" + existing.map(([table, value, order = "id"]) =>
    "(select jsonb_agg(" + value + " order by " + order + ") from " + table + " r)").join(",") + ");");
  const before = snapshot();
  const workdir = process.env.INTELLILEARN_TEST_WORKDIR;
  assert.equal(basename(workdir), project);
  copyFileSync(join("supabase", "migrations", migration), join(workdir, "supabase", "migrations", migration));

  function push() {
    const result = spawnSync(process.execPath, [
      "node_modules/supabase/dist/supabase.js", "db", "push", "--skip-vault", "--workdir", workdir,
    ], { timeout: 45_000, encoding: "utf8", windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
  }
  push();
  assert.equal(sql("select count(*) from supabase_migrations.schema_migrations;"), String(beforeVersionCount + 1));
  assert.equal(snapshot(), before);
  push();
  assert.equal(snapshot(), before);
  assert.equal(sql("select count(*) from public.student_profiles;"), predictionUpgrade || weakAreaUpgrade ? "1" : "0");
  if (weakAreaUpgrade) assert.equal(sql("select count(*) from intellilearn_weak_area.subject_targets;"), hasExistingTarget ? "1" : "0");
  if (tutorUpgrade) assert.equal(sql("select count(*) from intellilearn_tutor.ai_conversations;"), "0");
  if (learningUpgrade) {
    for (const table of ["study_plans", "study_tasks", "learning_resources"]) {
      assert.equal(sql("select count(*) from intellilearn_learning." + table + ";"), "0");
    }
    assert.equal(sql("select count(*) from intellilearn_tutor.ai_conversations;"), "1");
    assert.equal(sql("select count(*) from intellilearn_tutor.ai_messages;"), "1");
  }
  if (predictionUpgrade) {
    for (const table of ["ml_model_versions", "performance_predictions", "prediction_windows"]) {
      assert.equal(sql("select count(*) from intellilearn_prediction." + table + ";"), "0");
    }
  }
  assert.equal(sql("select account_status from public.profiles where id=" + literal(admin.id) + ";"), "active");
  assert.deepEqual((await scoped.from("profiles").select("id,account_status").eq("id", admin.id).single()).data, {
    id: admin.id, account_status: "active",
  });
});
