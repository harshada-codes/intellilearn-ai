import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { basename, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { client, project, secret, sql } from "../authentication/fixtures.mjs";
import { bootstrapAdministrator, dayOffset, fixtureAccount, literal, localDate, rawSession } from "../institutional/fixtures.mjs";

const migration = "20261205182400_student_academic_profile.sql";

test("FR-02 upgrade preserves the existing Administrator, institution and audit history", { timeout: 120_000 }, async () => {
  assert.equal(sql("select count(*) from supabase_migrations.schema_migrations;"), "4");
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
  async function institution(action, input) {
    const result = await client(secret).rpc("institution_change", {
      p_actor: admin.id, p_session: data.claims.session_id, p_action: action,
      p_request: globalThis.crypto.randomUUID(), p_input: { verified: true, sourceReference: source, ...input },
    });
    assert.equal(result.error, null);
    return result.data;
  }
  const session = await institution("session_created", { name: "Fixture FR-02 upgrade session", startsOn: date, endsOn: dayOffset(date, 20) });
  const division = await institution("division_created", { academicYearId: session, branchId: branch, semesterId: semester, label: "A" });
  const subject = await institution("subject_created", { branchId: branch, semesterId: semester, code: "FIX-UPGRADE", name: "Fixture pre-upgrade subject" });
  await institution("assignment_created", { teacherId: teacher.id, divisionId: division, subjectId: subject });

  const existing = [
    ["auth.users", "jsonb_build_array(id, email_confirmed_at, updated_at)"],
    ...["profiles", "roles", "user_roles", "academic_years", "branches", "semesters", "divisions", "subjects", "teacher_assignments"]
      .map((table) => ["public." + table, "to_jsonb(r)"]),
    ...["onboarding", "audit_logs"].map((table) => ["intellilearn_accounts." + table, "to_jsonb(r)"]),
  ];
  const snapshot = () => sql("select jsonb_build_array(" + existing.map(([table, value]) =>
    "(select jsonb_agg(" + value + " order by id) from " + table + " r)").join(",") + ");");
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
  assert.equal(sql("select count(*) from supabase_migrations.schema_migrations;"), "5");
  assert.equal(snapshot(), before);
  push();
  assert.equal(snapshot(), before);
  assert.equal(sql("select count(*) from public.student_profiles;"), "0");
  assert.equal(sql("select account_status from public.profiles where id=" + literal(admin.id) + ";"), "active");
  assert.deepEqual((await scoped.from("profiles").select("id,account_status").eq("id", admin.id).single()).data, {
    id: admin.id, account_status: "active",
  });
});
