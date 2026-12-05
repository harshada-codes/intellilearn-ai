import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { basename, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { client, project, secret, sql } from "../authentication/fixtures.mjs";
import { bootstrapAdministrator, dayOffset, fixtureAccount, literal, localDate, rawSession } from "./fixtures.mjs";

const migration = "20261205172520_institutional_management.sql";

test("Upgrade keeps the bootstrapped Administrator, history and previous audit events", { timeout: 120_000 }, async () => {
  assert.equal(sql("select count(*) from supabase_migrations.schema_migrations;"), "3");
  const { id: admin, credentials } = await bootstrapAdministrator(async ({ credentials: user, code }) => {
    const scoped = client();
    const verification = await scoped.auth.verifyOtp({ email: user.email, token: code, type: "signup" });
    assert.equal(verification.error, null);
    assert.equal((await scoped.auth.updateUser({ password: user.password })).error, null);
    const { data, error } = await scoped.auth.getClaims();
    assert.equal(error, null);
    const result = await client(secret).rpc("auth_finish_setup", {
      p_user: data.claims.sub, p_session: data.claims.session_id,
    });
    assert.equal(result.error, null);
    assert.equal((await scoped.auth.signOut({ scope: "global" })).error, null);
  });
  const teacher = await fixtureAccount("upgraded-teacher", "teacher");
  const date = localDate();
  const branch = sql("select id from public.branches where code='COMP';");
  const semester = sql("select id from public.semesters where number=1;");
  const assignmentIds = [];
  for (const [name, start, end] of [["Fixture final date", -10, 0], ["Fixture historical", -30, -11]]) {
    const session = sql("insert into public.academic_years(name,starts_on,ends_on) values (" +
      [name, dayOffset(date, start), dayOffset(date, end)].map(literal).join(",") + ") returning id;");
    const division = sql("insert into public.divisions(academic_year_id,branch_id,semester_id,label) values (" +
      [session, branch, semester, "A"].map(literal).join(",") + ") returning id;");
    const subject = sql("insert into public.subjects(branch_id,semester_id,code,name) values (" +
      [branch, semester, name, name].map(literal).join(",") + ") returning id;");
    assignmentIds.push(sql("insert into public.teacher_assignments(teacher_id,division_id,subject_id,academic_year_id,branch_id,semester_id,active) values (" +
      [teacher.id, division, subject, session, branch, semester].map(literal).join(",") + ",true) returning id;"));
  }

  const snapshot = () => sql("select jsonb_build_object(" +
    "'identity',(select id from auth.users where id=" + literal(admin) + ")," +
    "'profiles',(select jsonb_agg(p order by id) from public.profiles p)," +
    "'roles',(select jsonb_agg(r order by id) from public.user_roles r)," +
    "'onboarding',(select jsonb_agg(jsonb_build_array(id,user_id,actor_id,requested_role,setup_at) order by id) from intellilearn_accounts.onboarding)," +
    "'audit',(select jsonb_agg(to_jsonb(a)-'details' order by id) from intellilearn_accounts.audit_logs a)," +
    "'sessions',(select jsonb_agg(to_jsonb(y)-'source_reference' order by id) from public.academic_years y)," +
    "'divisions',(select jsonb_agg(to_jsonb(d)-'source_reference' order by id) from public.divisions d)," +
    "'subjects',(select jsonb_agg(to_jsonb(s)-'source_reference'-'archived_at' order by id) from public.subjects s)," +
    "'allocations',(select jsonb_agg(to_jsonb(t)-'source_reference' order by id) from public.teacher_assignments t));");
  const before = snapshot();
  const workdir = process.env.INTELLILEARN_TEST_WORKDIR;
  assert.equal(basename(workdir), project);
  copyFileSync(join("supabase", "migrations", migration), join(workdir, "supabase", "migrations", migration));
  const push = () => {
    const result = spawnSync(process.execPath, [
      "node_modules/supabase/dist/supabase.js", "db", "push", "--skip-vault", "--workdir", workdir,
    ], { encoding: "utf8", timeout: 30_000, windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
  };
  push();
  assert.equal(sql("select count(*) from supabase_migrations.schema_migrations;"), "4");
  assert.equal(snapshot(), before);
  assert.equal(sql("select count(*) from intellilearn_accounts.audit_logs where details is not null;"), "0");
  push();
  assert.equal(snapshot(), before);

  const administrator = await rawSession(credentials);
  const profiles = await administrator.scoped.from("profiles").select("id,account_status").eq("id", admin).single();
  assert.deepEqual(profiles.data, { id: admin, account_status: "active" });
  const teacherSession = await rawSession(teacher.credentials);
  const allocations = await teacherSession.scoped.from("teacher_assignments").select("id");
  assert.equal(allocations.error, null);
  assert.deepEqual(allocations.data, [{ id: assignmentIds[0] }]);

  function insertOverlappingSession(name, firstDay, lastDay) {
    return new Promise((resolve, reject) => {
      const writer = spawn("docker", ["exec", "-i", "supabase_db_" + project, "psql", "-XqAt", "-U", "postgres", "-d", "postgres",
        "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"], { windowsHide: true });
      let errorText = "";
      writer.stderr.setEncoding("utf8").on("data", (chunk) => { errorText += chunk; });
      writer.stdout.resume();
      writer.on("error", reject);
      writer.on("close", (status) => resolve({ status, errorText }));
      writer.stdin.end("begin; insert into public.academic_years(name,starts_on,ends_on) values (" +
        [name, dayOffset(date, firstDay), dayOffset(date, lastDay)].map(literal).join(",") +
        "); select pg_sleep(0.5); commit;\n");
    });
  }
  const race = await Promise.all([
    insertOverlappingSession("Fixture direct race A", 5, 10),
    insertOverlappingSession("Fixture direct race B", 10, 15),
  ]);
  assert.equal(race.filter(({ status }) => status === 0).length, 1);
  assert.match(race.find(({ status }) => status !== 0).errorText, /23P01.*academic_years_no_overlap/);
});
