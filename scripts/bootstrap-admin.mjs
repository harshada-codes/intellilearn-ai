import console from "node:console";
import process from "node:process";

import { spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const { fetch } = globalThis;

const project = process.env.INTELLILEARN_TEST_PROJECT ?? "intellilearn-ai";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY;
const email = process.argv[2]?.trim().toLowerCase();
const name = process.argv[3]?.trim();
const port = url?.match(/^http:\/\/127\.0\.0\.1:(\d+)$/)?.[1];
const allowed = (project === "intellilearn-ai" && port === "54321") ||
  (/^intellilearn-auth-check-[a-f0-9]{8}$/.test(project) && /^55\d{3}$/.test(port ?? ""));

function docker(args, input) {
  const result = spawnSync("docker", args, { input, encoding: "utf8", timeout: 30_000 });
  if (result.status !== 0) throw new Error("The trusted local Docker operation was rejected.");
  return result.stdout.trim();
}

function literal(value) {
  return "'" + value.replaceAll("'", "''") + "'";
}

function query(statement) {
  return docker(["exec", "-i", "supabase_db_" + project, "psql",
    "-XqAt", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], statement + "\n");
}

async function main() {
  if (!allowed || !publishable?.startsWith("sb_publishable_") || !secret?.startsWith("sb_secret_")) {
    throw new Error("Set the local Supabase URL and keys before running the trusted bootstrap command.");
  }
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !name || name.length > 200 || [...name].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
    throw new Error('Usage: node scripts/bootstrap-admin.mjs "operator@example.test" "Full name"');
  }

  const bindings = docker(["port", "supabase_kong_" + project, "8000/tcp"]).split(/\r?\n/);
  if (!bindings.includes("127.0.0.1:" + port) ||
    bindings.some((binding) => binding !== "127.0.0.1:" + port && binding !== "[::1]:" + port)) {
    throw new Error("The Supabase gateway must be bound exclusively to the expected loopback port.");
  }

  const settingsResponse = await fetch(url + "/auth/v1/settings");
  const settings = await settingsResponse.json();
  if (!settingsResponse.ok || settings.mailer_autoconfirm !== false || settings.disable_signup !== true) {
    throw new Error("Start the approved local Supabase Auth configuration first.");
  }

  const authOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  const operator = createClient(url, secret, authOptions);
  const sender = createClient(url, publishable, authOptions);
  const request = query("select intellilearn_accounts.bootstrap_request(" + literal(email) + "," + literal(name) + ");");
  if (!/^[0-9a-f-]{36}$/.test(request)) throw new Error("Invalid bootstrap request.");
  const apply = () => query("select intellilearn_accounts.bootstrap_apply(" + literal(request) + "::uuid);");
  let state = apply();
  if (state === "identity_required") {
    const created = await operator.auth.admin.createUser({
      email, email_confirm: false, app_metadata: { onboarding_request: request },
    });
    if (created.error && !["email_exists", "user_already_exists"].includes(created.error.code ?? "")) {
      throw new Error("Identity creation failed. Run the same command to retry.");
    }
    state = apply();
  }

  if (state === "activated") {
    console.log("The first Administrator is active.");
    return;
  }

  if (state !== "setup_required") throw new Error("The reserved identity could not be verified.");
  const sent = await sender.auth.resend({ email, type: "signup" });
  if (sent.error && sent.error.status !== 429) throw new Error("Setup email could not be sent. Run the same command to retry.");
  console.log("Complete email verification and password setup in the application, then run the same command again.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Local bootstrap failed.");
  process.exitCode = 1;
});
