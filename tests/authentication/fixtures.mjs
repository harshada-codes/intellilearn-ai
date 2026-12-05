import process from "node:process";
import { URLSearchParams } from "node:url";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";

const { fetch } = globalThis;

export const project = process.env.INTELLILEARN_TEST_PROJECT;
export const api = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const mail = process.env.INTELLILEARN_TEST_MAIL_URL;
export const origin = process.env.INTELLILEARN_APP_ORIGIN;
export const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const secret = process.env.SUPABASE_SECRET_KEY;
assert.match(project ?? "", /^intellilearn-auth-check-[a-f0-9]{8}$/);
assert.match(api ?? "", /^http:\/\/127\.0\.0\.1:55\d{3}$/);
assert.match(mail ?? "", /^http:\/\/127\.0\.0\.1:55\d{3}$/);
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:3\d{3}$/);
assert.ok(publishableKey?.startsWith("sb_publishable_") && secret?.startsWith("sb_secret_"));

export function client(key = publishableKey) {
  return createClient(api, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function account(label) {
  return { email: label + "." + randomUUID() + "@example.test", password: randomUUID() };
}

export function docker(args, input) {
  const result = spawnSync("docker", args, { encoding: "utf8", input, timeout: 30_000 });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

export function sql(statement) {
  return docker(["exec", "-i", "supabase_db_" + project, "psql",
    "-XqAt", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], statement + "\n");
}

export async function codeFor(email, subject) {
  const query = new URLSearchParams({ query: "to:" + email });
  for (let attempt = 0; attempt < 30; attempt++) {
    const data = await (await fetch(mail + "/api/v1/search?" + query)).json();
    const item = data.messages?.find((message) => message.Subject === subject);
    if (item) {
      const message = await (await fetch(mail + "/api/v1/message/" + item.ID)).json();
      const code = message.HTML?.match(/<strong>(\d{6})<\/strong>/)?.[1];
      if (code) return code;
    }
    await setTimeout(300);
  }
  assert.fail("Expected Mailpit message did not arrive");
}
