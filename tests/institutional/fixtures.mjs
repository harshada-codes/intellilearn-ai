import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import process from "node:process";
import { setTimeout } from "node:timers/promises";
import { account, api, client, codeFor, origin, secret, sql } from "../authentication/fixtures.mjs";

const { fetch, URL } = globalThis;

export class BrowserSession {
  cookies = new Map();

  async request(path, { body, method = body ? "POST" : "GET", requestOrigin = origin } = {}) {
    const headers = { Cookie: [...this.cookies].map(([key, value]) => key + "=" + value).join("; ") };
    if (body) {
      headers.Origin = requestOrigin;
      headers["Content-Type"] = "application/json";
    }
    const response = await fetch(origin + path, {
      headers, method, redirect: "manual", body: body ? JSON.stringify(body) : undefined,
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(";");
      const equals = pair.indexOf("=");
      const key = pair.slice(0, equals);
      if (/;\s*max-age=0(?:;|$)/i.test(cookie)) this.cookies.delete(key);
      else this.cookies.set(key, pair.slice(equals + 1));
    }
    return response;
  }

  async json(path, status, options) {
    const response = await this.request(path, options);
    const payload = await response.json();
    assert.equal(response.status, status, JSON.stringify(payload.error));
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    return payload.data ?? payload.error;
  }
}

export function literal(value) {
  return "'" + String(value).replaceAll("'", "''") + "'";
}

export async function fixtureAccount(label, role, status = "active", verified = true) {
  const credentials = account(label.toLowerCase().replaceAll(" ", "-"));
  const created = await client(secret).auth.admin.createUser({ ...credentials, email_confirm: verified });
  assert.equal(created.error, null);
  const id = created.data.user.id;
  sql("insert into public.profiles(id, full_name, account_status) values (" +
    [id, "Fixture " + label, status].map(literal).join(",") + ");");
  if (role) sql("insert into public.user_roles(user_id, role_code) values (" + [id, role].map(literal).join(",") + ");");
  return { id, credentials };
}

export async function bootstrapAdministrator(prepare) {
  const credentials = account("institution-admin");
  const bootstrap = () => {
    const result = spawnSync(process.execPath, ["scripts/bootstrap-admin.mjs", credentials.email, "Fixture Administrator"], {
      encoding: "utf8", timeout: 30_000,
    });
    assert.equal(result.status, 0, "Test Administrator bootstrap failed");
  };
  const browser = new BrowserSession();
  bootstrap();
  const code = await codeFor(credentials.email, "Verify your IntelliLearn AI email");
  await prepare({ credentials, browser, code });
  bootstrap();
  const id = sql("select user_id from public.user_roles where role_code='administrator';");
  assert.match(id, /^[0-9a-f-]{36}$/);
  return { credentials, browser, id };
}

export async function login(credentials, browser = new BrowserSession()) {
  await browser.json("/api/auth/login", 200, { body: credentials });
  return browser;
}

export async function rawSession(credentials) {
  const scoped = client();
  const result = await scoped.auth.signInWithPassword(credentials);
  assert.equal(result.error, null);
  assert.ok(result.data.session?.access_token);
  return { scoped, token: result.data.session.access_token };
}

export function dayOffset(date, days) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
}

export function localDate() {
  return sql("select timezone('Asia/Kolkata', statement_timestamp())::date;");
}

export async function startApplication(t) {
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", new URL(origin).port], {
    windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.resume();
  server.stderr.resume();
  t.after(() => {
    if (server.exitCode === null) spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { windowsHide: true });
  });
  for (let index = 0; index < 80 && server.exitCode === null; index++) {
    try { if ((await fetch(origin)).ok) return; } catch { /* Server is starting. */ }
    await setTimeout(300);
  }
  assert.fail("Isolated Next.js server did not start for " + new URL(api).host);
}
