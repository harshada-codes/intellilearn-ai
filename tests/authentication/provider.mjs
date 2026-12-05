import assert from "node:assert/strict";
import { test } from "node:test";
import { account, api, client, codeFor, docker, project, secret, sql } from "./fixtures.mjs";

const { fetch } = globalThis;

test("pinned local Auth settings and application-mediated email/password setup", async (t) => {
  const operator = client(secret);
  const anonymous = client();
  const identity = account("provider");
  const settings = await (await fetch(api + "/auth/v1/settings")).json();
  assert.equal(settings.disable_signup, true);
  assert.equal(settings.mailer_autoconfirm, false);
  const effective = docker(["exec", "supabase_auth_" + project, "printenv",
    "GOTRUE_PASSWORD_MIN_LENGTH", "GOTRUE_MAILER_OTP_EXP", "GOTRUE_SMTP_MAX_FREQUENCY"]);
  assert.deepEqual(effective.split(/\r?\n/).slice(0, 2), ["12", "900"]);
  assert.match(effective.split(/\r?\n/)[2], /^(60s?|1m0s)$/);
  assert.ok((await anonymous.auth.signUp(identity)).error);
  const created = await operator.auth.admin.createUser({ email: identity.email, email_confirm: false });
  assert.equal(created.error?.code, undefined);
  const id = created.data.user.id;
  t.after(async () => {
    assert.equal((await operator.auth.admin.deleteUser(id)).error, null);
    assert.equal(sql("select count(*) from auth.users;"), "0");
  });
  assert.equal(created.data.user.email_confirmed_at, undefined);

  const resend = () => anonymous.auth.resend({ type: "signup", email: identity.email });
  assert.equal((await resend()).error?.code, undefined);
  assert.equal((await resend()).error?.status, 429);
  const code = await codeFor(identity.email, "Verify your IntelliLearn AI email");
  const verified = await anonymous.auth.verifyOtp({ type: "signup", email: identity.email, token: code });
  assert.equal(verified.error?.code, undefined);
  assert.ok(verified.data.user.email_confirmed_at);
  assert.ok((await anonymous.auth.updateUser({ password: "11letters++" })).error);
  assert.equal((await anonymous.auth.updateUser({ password: identity.password })).error?.code, undefined);
  assert.equal((await anonymous.auth.signOut({ scope: "global" })).error?.code, undefined);
  assert.equal((await client().auth.signInWithPassword(identity)).error?.code, undefined);
  assert.ok((await client().auth.verifyOtp({ type: "signup", email: identity.email, token: code })).error);
});
