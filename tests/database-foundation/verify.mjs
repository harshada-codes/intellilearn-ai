import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { env } from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { createClient } from "@supabase/supabase-js";

const project = env.INTELLILEARN_TEST_PROJECT;
const apiUrl = new URL(env.INTELLILEARN_TEST_API_URL);
const publishableKey = env.INTELLILEARN_TEST_PUBLISHABLE_KEY;
const adminKey = env.INTELLILEARN_TEST_SECRET_KEY;

assert.match(project ?? "", /^intellilearn-foundation-check-[a-z0-9-]+$/);
assert.match(apiUrl.origin, /^http:\/\/127\.0\.0\.1:55\d{3}$/);
assert.equal(apiUrl.href, apiUrl.origin + "/");
assert.ok(publishableKey && adminKey, "Isolated stack credentials are required");

function docker(args, input) {
  const result = spawnSync("docker", args, { input, encoding: "utf8", timeout: 30_000 });
  if (result.error) throw result.error;
  return result;
}

const gateway = docker(["port", "supabase_kong_" + project, "8000/tcp"]);
assert.equal(gateway.status, 0, gateway.stderr);
const bindings = gateway.stdout.trim().split(/\r?\n/);
assert.ok(bindings.includes("127.0.0.1:" + apiUrl.port));
assert.ok(bindings.every((binding) =>
  ["127.0.0.1:", "[::1]:"].some((host) => binding === host + apiUrl.port)));

const authOptions = {
  auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
};
const operator = createClient(apiUrl.origin, adminKey, authOptions);

const tables = [
  "profiles", "roles", "user_roles", "branches", "academic_years",
  "semesters", "divisions", "subjects", "teacher_assignments",
];

function query(statement) {
  return docker([
    "exec", "-i", "supabase_db_" + project, "psql", "-XqAt",
    "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose",
  ], statement + "\n");
}

function sql(statement) {
  const result = query(statement);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function value(input) {
  return "'" + input.replaceAll("'", "''") + "'";
}

function tuple(...inputs) {
  return "(" + inputs.map(value).join(", ") + ")";
}

function rows(result) {
  assert.equal(result.error, null);
  return result.data;
}

async function expectIds(client, table, column, ids) {
  const result = rows(await client.from(table).select(column));
  assert.deepEqual(result.map((row) => row[column]).sort(), [...ids].sort(), table);
}

async function expectNoAccess(client) {
  for (const table of tables) {
    await expectIds(client, table, "id", []);
  }
}

async function expectDenied(request) {
  const result = await request;
  assert.equal(result.error?.code, "42501");
}

test("foundation constraints and real Auth session policies", async (t) => {
  const runId = randomUUID();
  const password = randomUUID() + "!9a";
  const user = {};
  const ids = Object.fromEntries([
    "current", "past", "future", "ownDivision", "inactiveDivision", "otherDivision",
    "pastDivision", "futureDivision", "ownSubject", "inactiveSubject", "otherSubject",
    "pastSubject", "futureSubject", "ownAssignment", "inactiveAssignment",
    "otherAssignment", "pastAssignment", "futureAssignment",
  ].map((name) => [name, randomUUID()]));
  const idList = (...keys) => "(" + keys.map((key) => value(ids[key])).join(", ") + ")";
  const accounts = {
    student: ["active", "student"],
    peer: ["active", "student"],
    teacher: ["active", "teacher"],
    otherTeacher: ["active", "teacher"],
    admin: ["active", "administrator"],
    placement: ["active", "placement_officer"],
    recruiter: ["active", "recruiter"],
    pending: [null, "administrator"],
    roleless: ["active", null],
    authOnly: [null, null],
  };

  assert.equal(sql("select count(*) from auth.users;"), "0", "Use a fresh test stack");
  assert.equal(sql("select count(*) from public.academic_years;"), "0", "Use a fresh test stack");

  t.after(async () => {
    sql(`
      begin;
      delete from public.teacher_assignments where id in
        ${idList("ownAssignment", "inactiveAssignment", "otherAssignment", "pastAssignment", "futureAssignment")};
      delete from public.subjects where id in
        ${idList("ownSubject", "inactiveSubject", "otherSubject", "pastSubject", "futureSubject")};
      delete from public.divisions where id in
        ${idList("ownDivision", "inactiveDivision", "otherDivision", "pastDivision", "futureDivision")};
      delete from public.academic_years where id in ${idList("current", "past", "future")};
      commit;
    `);
    for (const { id } of Object.values(user)) {
      const result = await operator.auth.admin.deleteUser(id);
      assert.equal(result.error, null);
    }
    assert.equal(sql("select count(*) from auth.users;"), "0");
    assert.equal(sql("select count(*) from public.profiles;"), "0");
  });

  for (const name of Object.keys(accounts)) {
    const email = name.toLowerCase() + "." + runId + "@example.com";
    const created = await operator.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { role: "administrator" },
    });
    assert.equal(created.error, null);
    const id = created.data.user.id;
    const client = createClient(apiUrl.origin, publishableKey, authOptions);
    user[name] = { id, client, email };
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.equal(signedIn.error, null);
    assert.equal(signedIn.data.user.id, id);
    assert.ok(signedIn.data.session?.access_token, "Auth returned a signed session for " + name);
    user[name].token = signedIn.data.session.access_token;
  }

  const comp = sql("select id from public.branches where code = 'COMP';");
  const it = sql("select id from public.branches where code = 'IT';");
  const first = sql("select id from public.semesters where number = 1;");
  const second = sql("select id from public.semesters where number = 2;");
  const today = "pg_catalog.timezone('Asia/Kolkata', pg_catalog.statement_timestamp())::date";

  const insertDivision = (id, session, branch, semester, label) =>
    "insert into public.divisions (id, academic_year_id, branch_id, semester_id, label) values " +
    tuple(id, session, branch, semester, label) + ";";
  const insertSubject = (id, branch, semester, code) =>
    "insert into public.subjects (id, branch_id, semester_id, code, name) values " +
    tuple(id, branch, semester, code, "Synthetic test subject") + ";";
  const insertAssignment = (id, teacher, subject, division, branch, semester, status, session = ids.current) =>
    "insert into public.teacher_assignments (id, teacher_id, subject_id, division_id, academic_year_id, branch_id, semester_id, active) values " +
    tuple(id, teacher, subject, division, session, branch, semester, status ? "true" : "false") + ";";

  const provision = Object.entries(accounts).flatMap(([name, [status, role]]) => {
    const id = user[name].id;
    if (name === "authOnly") return [];
    const profile = status
      ? "insert into public.profiles (id, full_name, account_status) values " + tuple(id, name, status)
      : "insert into public.profiles (id, full_name) values " + tuple(id, name);
    return role
      ? [profile + ";", "insert into public.user_roles (user_id, role_code) values " + tuple(id, role) + ";"]
      : [profile + ";"];
  });

  sql(`
    begin;
    ${provision.join("\n")}
    insert into public.academic_years (id, name, starts_on, ends_on) values
      (${value(ids.current)}, 'Fixture current session', ${today}, ${today} + 1),
      (${value(ids.past)}, 'Fixture past session', ${today} - 40, ${today} - 1),
      (${value(ids.future)}, 'Fixture future session', ${today} + 2, ${today} + 40);
    ${insertDivision(ids.ownDivision, ids.current, comp, first, "A")}
    ${insertDivision(ids.inactiveDivision, ids.current, comp, first, "B")}
    ${insertDivision(ids.otherDivision, ids.current, it, second, "A")}
    ${insertDivision(ids.pastDivision, ids.past, comp, first, "A")}
    ${insertDivision(ids.futureDivision, ids.future, comp, first, "A")}
    ${insertSubject(ids.ownSubject, comp, first, "FIXTURE-CURRENT")}
    ${insertSubject(ids.inactiveSubject, comp, first, "FIXTURE-INACTIVE")}
    ${insertSubject(ids.otherSubject, it, second, "FIXTURE-OTHER")}
    ${insertSubject(ids.pastSubject, comp, first, "FIXTURE-PAST")}
    ${insertSubject(ids.futureSubject, comp, first, "FIXTURE-FUTURE")}
    ${insertAssignment(ids.ownAssignment, user.teacher.id, ids.ownSubject, ids.ownDivision, comp, first, true)}
    ${insertAssignment(ids.inactiveAssignment, user.teacher.id, ids.inactiveSubject, ids.inactiveDivision, comp, first, false)}
    ${insertAssignment(ids.otherAssignment, user.otherTeacher.id, ids.otherSubject, ids.otherDivision, it, second, true)}
    ${insertAssignment(ids.pastAssignment, user.teacher.id, ids.pastSubject, ids.pastDivision, comp, first, true, ids.past)}
    ${insertAssignment(ids.futureAssignment, user.teacher.id, ids.futureSubject, ids.futureDivision, comp, first, true, ids.future)}
    commit;
  `);

  const newId = randomUUID();
  const invalid = [
    ["duplicate current role", "23505", `insert into public.user_roles (user_id, role_code) values ${tuple(user.student.id, "administrator")};`],
    ["invalid account status", "23514", "update public.profiles set account_status = 'approved';"],
    ["blank profile name", "23514", "update public.profiles set full_name = '  ';"],
    ["duplicate role code", "23505", "insert into public.roles (code, name) values ('student', 'Duplicate');"],
    ["duplicate branch code", "23505", "insert into public.branches (code, name) values ('COMP', 'Duplicate');"],
    ["duplicate semester number", "23505", "insert into public.semesters (number) values (1);"],
    ["semester zero", "23514", "insert into public.semesters (number) values (0);"],
    ["semester nine", "23514", "insert into public.semesters (number) values (9);"],
    ["invalid division label", "23514", insertDivision(newId, ids.current, comp, first, "C")],
    ["missing academic session", "23503", insertDivision(newId, newId, comp, first, "A")],
    ["duplicate division", "23505", insertDivision(newId, ids.current, comp, first, "A")],
    ["reversed session dates", "23514", `insert into public.academic_years (name, starts_on, ends_on) values ('Invalid dates', ${today}, ${today} - 2);`],
    ["duplicate session dates", "23505", `insert into public.academic_years (name, starts_on, ends_on) values ('Duplicate dates', ${today}, ${today} + 1);`],
    ["case-insensitive duplicate subject code", "23505", insertSubject(newId, comp, first, "fixture-current")],
    ["duplicate allocation", "23505", insertAssignment(newId, user.teacher.id, ids.ownSubject, ids.ownDivision, comp, first, true)],
    ["assignment for non-teacher", "23503", insertAssignment(newId, user.student.id, ids.ownSubject, ids.ownDivision, comp, first, true), "teacher_assignments_teacher_role_fkey"],
    ["assignment subject mismatch", "23503", insertAssignment(newId, user.teacher.id, ids.otherSubject, ids.ownDivision, comp, first, true), "teacher_assignments_subject_fkey"],
    ["assignment division mismatch", "23503", insertAssignment(newId, user.teacher.id, ids.ownSubject, ids.otherDivision, comp, first, true), "teacher_assignments_division_fkey"],
    ["assignment session mismatch", "23503", insertAssignment(newId, user.otherTeacher.id, ids.ownSubject, ids.ownDivision, comp, first, true, ids.past), "teacher_assignments_division_fkey"],
    ["changing a referenced subject semester", "23503", `update public.subjects set semester_id = ${value(second)} where id = ${value(ids.ownSubject)};`],
    ["moving an allocated division to a different session", "23503", `update public.divisions set academic_year_id = ${value(ids.past)} where id = ${value(ids.inactiveDivision)};`],
    ["deleting a referenced historic division", "23503", `delete from public.divisions where id = ${value(ids.pastDivision)};`],
    ["changing a referenced Teacher role", "23503", `update public.user_roles set role_code = 'student' where user_id = ${value(user.teacher.id)};`],
  ];
  for (const [name, code, statement, constraint] of invalid) {
    await t.test(name, () => {
      const rejected = query("begin; " + statement + " rollback;");
      assert.notEqual(rejected.status, 0, "The invalid write succeeded");
      assert.match(rejected.stderr, new RegExp("ERROR:\\s+" + code + ":"));
      if (constraint) assert.ok(rejected.stderr.includes(constraint), rejected.stderr);
    });
  }

  await t.test("status defaults and Auth deletion rules", () => {
    assert.equal(sql("select account_status from public.profiles where id = " + value(user.pending.id) + ";"), "pending");
    const cascade = sql(`
      begin;
      delete from auth.users where id = ${value(user.peer.id)};
      select count(*) from public.profiles where id = ${value(user.peer.id)};
      select count(*) from public.user_roles where user_id = ${value(user.peer.id)};
      rollback;
    `);
    assert.equal(cascade.replaceAll("\r", ""), "0\n0");
    const retained = query(`begin; delete from auth.users where id = ${value(user.teacher.id)}; rollback;`);
    assert.match(retained.stderr, /ERROR:\s+23503:/);
  });

  await t.test("signed-out and service-role API grants deny foundation reads and writes", async () => {
    const anon = createClient(apiUrl.origin, publishableKey, authOptions);
    for (const table of tables) {
      await expectDenied(anon.from(table).select("id"));
      await expectDenied(operator.from(table).select("id"));
    }
    await expectDenied(anon.from("profiles").insert({ id: user.authOnly.id, full_name: "Fixture" }));
    await expectDenied(operator.from("branches").update({ name: "Fixture" }).eq("id", comp));
  });

  await t.test("unapproved identities cannot read any foundation rows", async () => {
    await expectNoAccess(user.pending.client);
    await expectNoAccess(user.roleless.client);
    await expectNoAccess(user.authOnly.client);
    const updated = rows(await user.pending.client.from("profiles")
      .update({ full_name: "Unexpected pending edit" }).eq("id", user.pending.id).select("id"));
    assert.deepEqual(updated, []);
  });

  await t.test("student, placement and recruiter identity and mutation boundaries", async () => {
    for (const [name, code] of [["student", "student"], ["placement", "placement_officer"], ["recruiter", "recruiter"]]) {
      const { id, client } = user[name];
      await expectIds(client, "profiles", "id", [id]);
      await expectIds(client, "user_roles", "user_id", [id]);
      await expectIds(client, "roles", "code", [code]);
      for (const table of tables.slice(3)) await expectIds(client, table, "id", []);
    }

    const { client, id } = user.student;
    const [before] = rows(await client.from("profiles").select("updated_at"));
    const [after] = rows(await client.from("profiles")
      .update({ full_name: "Updated fixture name" }).eq("id", id).select("full_name,updated_at"));
    assert.equal(after.full_name, "Updated fixture name");
    assert.ok(after.updated_at > before.updated_at);
    assert.deepEqual(rows(await client.from("profiles").update({ full_name: "Unauthorized" })
      .eq("id", user.peer.id).select("id")), []);
    for (const name of ["placement", "recruiter", "admin"]) {
      assert.deepEqual(rows(await user[name].client.from("profiles").update({ full_name: "Unauthorized" })
        .eq("id", user[name].id).select("id")), []);
    }
  });

  await t.test("teacher access is limited to the linked current, active allocations", async () => {
    const { client, id } = user.teacher;
    await expectIds(client, "profiles", "id", [id]);
    await expectIds(client, "roles", "code", ["teacher"]);
    await expectIds(client, "user_roles", "user_id", [id]);
    await expectIds(client, "branches", "id", [comp]);
    await expectIds(client, "semesters", "id", [first]);
    await expectIds(client, "academic_years", "id", [ids.current]);
    await expectIds(client, "divisions", "id", [ids.ownDivision]);
    await expectIds(client, "subjects", "id", [ids.ownSubject]);
    await expectIds(client, "teacher_assignments", "id", [ids.ownAssignment]);
    await expectIds(user.otherTeacher.client, "teacher_assignments", "id", [ids.otherAssignment]);
    await expectDenied(client.from("teacher_assignments").update({ active: true }).eq("id", ids.inactiveAssignment));
    assert.deepEqual(rows(await client.from("profiles").update({ full_name: "Updated teacher name" })
      .eq("id", id).select("id")), [{ id }]);
  });

  await t.test("existing teacher session loses access on allocation and account changes", async () => {
    const { client, id, token } = user.teacher;
    sql(`update public.teacher_assignments set active = false where id = ${value(ids.ownAssignment)};`);
    for (const table of tables.slice(3)) await expectIds(client, table, "id", []);
    sql(`update public.teacher_assignments set active = true where id = ${value(ids.ownAssignment)};`);
    for (const status of ["pending", "suspended"]) {
      sql(`update public.profiles set account_status = ${value(status)} where id = ${value(id)};`);
      await expectNoAccess(client);
      const session = await client.auth.getSession();
      assert.equal(session.error, null);
      assert.ok(session.data.session?.access_token === token, "The original token was still in use");
    }
    sql(`update public.profiles set account_status = 'active' where id = ${value(id)};`);
    await expectIds(client, "teacher_assignments", "id", [ids.ownAssignment]);
  });

  await t.test("database role controls access even when Auth user metadata claims Administrator", async () => {
    const { client, id } = user.student;
    const changed = await client.auth.updateUser({ data: { role: "administrator", account_status: "active" } });
    assert.equal(changed.error, null);
    const renewed = await client.auth.refreshSession();
    assert.equal(renewed.error, null);
    await expectIds(client, "profiles", "id", [id]);
    await expectIds(client, "roles", "code", ["student"]);
    await expectDenied(client.from("user_roles").update({ role_code: "administrator" }).eq("user_id", id));
    await expectDenied(client.from("user_roles").insert({ user_id: id, role_code: "administrator" }));
    await expectDenied(client.from("profiles").update({ account_status: "active" }).eq("id", id));
    await expectDenied(client.from("profiles").insert({ id: user.authOnly.id, full_name: "Injected", account_status: "active" }));
    await expectDenied(client.from("profiles").delete().eq("id", id));
  });

  await t.test("Administrator reads the foundation but has no privileged Data API writes", async () => {
    const { client } = user.admin;
    await expectIds(client, "profiles", "id", Object.entries(user).filter(([name]) => name !== "authOnly").map(([, account]) => account.id));
    await expectIds(client, "user_roles", "user_id", Object.entries(user).filter(([name]) => accounts[name][1]).map(([, account]) => account.id));
    await expectIds(client, "roles", "code", ["administrator", "placement_officer", "recruiter", "student", "teacher"]);
    await expectIds(client, "branches", "code", ["AIDS", "CIVIL", "COMP", "ENTC", "IT", "MECH"]);
    await expectIds(client, "semesters", "number", [1, 2, 3, 4, 5, 6, 7, 8]);
    await expectIds(client, "academic_years", "id", [ids.current, ids.past, ids.future]);
    await expectIds(client, "divisions", "id", [ids.ownDivision, ids.inactiveDivision, ids.otherDivision, ids.pastDivision, ids.futureDivision]);
    await expectIds(client, "subjects", "id", [ids.ownSubject, ids.inactiveSubject, ids.otherSubject, ids.pastSubject, ids.futureSubject]);
    await expectIds(client, "teacher_assignments", "id", [ids.ownAssignment, ids.inactiveAssignment, ids.otherAssignment, ids.pastAssignment, ids.futureAssignment]);
    await expectDenied(client.from("profiles").update({ account_status: "active" }).eq("id", user.pending.id));
    await expectDenied(client.from("user_roles").insert({ user_id: user.roleless.id, role_code: "administrator" }));
    await expectDenied(client.from("roles").update({ name: "Unauthorized" }).eq("code", "student"));
    await expectDenied(client.from("branches").delete().eq("id", comp));
    await expectDenied(client.from("semesters").update({ number: 8 }).eq("id", first));
    await expectDenied(client.from("academic_years").update({ name: "Unauthorized" }).eq("id", ids.current));
    await expectDenied(client.from("divisions").update({ label: "B" }).eq("id", ids.ownDivision));
    await expectDenied(client.from("subjects").update({ name: "Unauthorized" }).eq("id", ids.ownSubject));
    await expectDenied(client.from("teacher_assignments").update({ active: true }).eq("id", ids.inactiveAssignment));
    assert.equal((await client.rpc("current_active_role")).error?.code, "PGRST202");
    assert.equal((await client.schema("intellilearn_private").rpc("current_teacher_assignment_ids")).error?.code, "PGRST106");
  });
});
