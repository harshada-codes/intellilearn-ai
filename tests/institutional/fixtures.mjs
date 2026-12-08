import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { request as httpRequest } from "node:http";
import { Buffer } from "node:buffer";
import process from "node:process";
import { setTimeout } from "node:timers/promises";
import { account, api, client, codeFor, origin, secret, sql } from "../authentication/fixtures.mjs";

const { fetch, URL, Headers, Response } = globalThis;

export class BrowserSession {
  cookies = new Map();

  async request(path, { body, method = body ? "POST" : "GET", requestOrigin = origin } = {}) {
    const headers = { Cookie: [...this.cookies].map(([key, value]) => key + "=" + value).join("; ") };
    if (body || method === "DELETE") {
      headers.Origin = requestOrigin;
    }
    if (body) {
      headers["Content-Type"] = "application/json";
    }
    const payload = body ? JSON.stringify(body) : "";
    if (payload) headers["Content-Length"] = Buffer.byteLength(payload);
    const response = await new Promise((resolve, reject) => {
      const request = httpRequest(origin + path, { method, headers, agent: false }, (incoming) => {
        const chunks = [];
        incoming.on("data", (chunk) => chunks.push(chunk));
        incoming.on("error", reject);
        incoming.on("end", () => {
          const responseHeaders = new Headers();
          for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
            responseHeaders.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
          }
          resolve(new Response(chunks.length ? Buffer.concat(chunks) : null, {
            status: incoming.statusCode, headers: responseHeaders,
          }));
        });
      });
      request.on("error", reject);
      request.setTimeout(30_000, () => request.destroy(new Error("Isolated request timed out.")));
      request.end(payload);
    }).catch((cause) => {
      throw new Error(method + " " + path.split("?")[0] + " failed to reach the isolated application.", { cause });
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

export async function startApplication(t, { skipBuild = false } = {}) {
  const mode = process.env.INTELLILEARN_TEST_PRODUCTION === "1" ? "start" : "dev";
  if (mode === "start" && !skipBuild) {
    const build = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
      windowsHide: true, encoding: "utf8", timeout: 90_000,
    });
    assert.equal(build.status, 0, "Isolated production build failed: " + build.stderr);
  }
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", mode, "--hostname", "127.0.0.1", "--port", new URL(origin).port], {
    windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  let diagnostic = "";
  let stopping = false;
  for (const stream of [server.stdout, server.stderr]) {
    stream.on("data", (chunk) => { diagnostic = (diagnostic + chunk).slice(-6000); });
  }
  server.once("exit", (code) => {
    if (code && !stopping) t.diagnostic("Isolated Next.js exited with code " + code + ".\n" + diagnostic);
  });
  t.after(async () => {
    if (process.env.INTELLILEARN_TEST_SERVER_LOG === "1") t.diagnostic(diagnostic);
    if (server.exitCode === null) {
      stopping = true;
      const exited = new Promise((resolve) => server.once("exit", resolve));
      spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { windowsHide: true });
      await exited;
    }
  });
  for (let index = 0; index < 80 && server.exitCode === null; index++) {
    try { if ((await fetch(origin)).ok) return; } catch { /* Server is starting. */ }
    await setTimeout(300);
  }
  assert.fail("Isolated Next.js server did not start for " + new URL(api).host);
}
