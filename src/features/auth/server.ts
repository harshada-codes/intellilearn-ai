
import "server-only";

import { createHmac } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { localSupabaseConfig } from "@/lib/supabase/auth-session";
import type { Database } from "@/lib/supabase/database.types";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isRole, rolePaths, type Role } from "./paths";
import { isUuid, RequestError } from "./validation";

type Client = SupabaseClient<Database>;
export type Identity = { user: string; session: string };
type Registration = {
  email: string;
  name: string;
  role: Exclude<Role, "administrator">;
  organization?: string;
};
export type AccountContext = { status: "active" | "pending" | "suspended" | "unassigned"; role: Role | null };
export type AccountRow = {
  id: string;
  full_name: string;
  email: string;
  account_status: AccountContext["status"];
  role_code: Role | null;
  requested_role: Role | null;
  organization: string | null;
  verified: boolean | null;
};

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

export function appOrigin() {
  const origin = process.env.INTELLILEARN_APP_ORIGIN ?? "http://127.0.0.1:3000";
  const parsed = new URL(origin);
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.hostname !== "127.0.0.1" || parsed.origin !== origin) {
    throw new Error("FR-01 requires a configured loopback app origin.");
  }
  return origin;
}

export function operatorClient() {
  const { url } = localSupabaseConfig();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key?.startsWith("sb_secret_")) throw new Error("Set a local Supabase secret key on the server.");
  return createClient<Database>(url, key, options);
}

function transientClient() {
  const { url, publishableKey } = localSupabaseConfig();
  return createClient<Database>(url, publishableKey, options);
}

export function unavailable(): never {
  throw new RequestError(503, "auth_unavailable", "Authentication is temporarily unavailable. Try again shortly.");
}

function databaseError(error: { code?: string } | null) {
  if (!error) return;
  if (error.code === "42501") throw new RequestError(403, "forbidden", "You are not authorized to perform this operation.");
  if (error.code === "P0002") throw new RequestError(404, "account_not_found", "The account is unavailable.");
  if (error.code === "23514" || error.code === "23505") {
    throw new RequestError(409, "account_conflict", "The account is not eligible for this operation. Refresh the list and try again.");
  }
  unavailable();
}

export async function identityFor(client: Client, requirePassword = true): Promise<Identity | null> {
  const { data, error } = await client.auth.getClaims();
  if (error && (!error.status || error.status >= 500)) unavailable();
  const claims = data?.claims;
  if (!isUuid(claims?.sub) || !isUuid(claims?.session_id) || claims.is_anonymous === true) return null;
  if (requirePassword && !claims.amr?.some((entry) => typeof entry === "object" && entry.method === "password")) return null;
  return { user: claims.sub, session: claims.session_id };
}

export async function requireIdentity(client: Client) {
  const identity = await identityFor(client);
  if (!identity) throw new RequestError(401, "unauthenticated", "Sign in to continue.");
  return identity;
}

export async function contextFor(identity: Identity): Promise<AccountContext | null> {
  const { data, error } = await operatorClient().rpc("auth_account_context", {
    p_user: identity.user,
    p_session: identity.session,
  });
  databaseError(error);
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const { status, role } = data;
  if (status === "active" && isRole(role)) return { status, role };
  if (status === "pending" || status === "suspended") return { status, role: null };
  return { status: "unassigned", role: null };
}

export function destination(context: AccountContext | null) {
  return context?.role ? rolePaths[context.role] : context ? "/account/status" : "/auth/login";
}

export async function pageIdentityContext() {
  const identity = await identityFor(await createServerSupabaseClient());
  return { identity, context: identity && await contextFor(identity) };
}

export async function enforceLimit(method: string, subject: string) {
  const key = process.env.AUTH_RATE_LIMIT_SECRET;
  if (!key || key.length < 32) unavailable();
  const client = operatorClient();
  // The supported deployment for this milestone accepts loopback requests only.
  // Use one source bucket and an independent, keyed account bucket.
  for (const [scope, limit] of [["loopback", 95], ["account:" + subject, 8]] as const) {
    const bucket = createHmac("sha256", key).update(method + ":" + scope).digest("hex");
    const result = await client.rpc("auth_take_limit", { p_bucket: bucket, p_limit: limit, p_seconds: 300 });
    databaseError(result.error);
    if (!result.data) throw new RequestError(429, "rate_limited", "Too many attempts. Wait a few minutes and try again.");
  }
}

function actorArgs(actor?: Identity) {
  return actor ? { p_actor: actor.user, p_session: actor.session } : {};
}

export async function beginOnboarding(registration: Registration, actor?: Identity) {
  const operator = operatorClient();
  const { email, name, role, organization } = registration;
  const args = actorArgs(actor);
  const reservation = await operator.rpc("auth_reserve_account", {
    p_email: email, p_name: name, p_role: role, p_org: organization, ...args,
  });
  databaseError(reservation.error);
  const request = reservation.data;
  if (!request) {
    if (actor) throw new RequestError(409, "account_conflict", "An existing account or request uses this email.");
    return;
  }

  const attached = await operator.rpc("auth_attach_account", { p_request: request, ...args });
  databaseError(attached.error);
  if (!attached.data) {
    const created = await operator.auth.admin.createUser({
      email, email_confirm: false, app_metadata: { onboarding_request: request },
    });
    if (created.error && !["email_exists", "user_already_exists"].includes(created.error.code ?? "")) unavailable();
    const linked = await operator.rpc("auth_attach_account", { p_request: request, ...args });
    databaseError(linked.error);
    if (!linked.data) {
      if (actor) throw new RequestError(409, "account_conflict", "An existing account uses this email.");
      return;
    }
  }
  await sendCode(email, "signup");
}

export async function sendCode(email: string, type: "signup" | "recovery") {
  const auth = transientClient().auth;
  const result = type === "signup"
    ? await auth.resend({ email, type })
    : await auth.resetPasswordForEmail(email);
  if (result.error && (!result.error.status || result.error.status >= 500)) unavailable();
}

export async function setPassword(email: string, code: string, password: string, type: "signup" | "recovery") {
  const client = transientClient();
  const verified = await client.auth.verifyOtp({ email, token: code, type });
  if (verified.error || !verified.data.session) {
    if (verified.error && (!verified.error.status || verified.error.status >= 500)) unavailable();
    throw new RequestError(400, "invalid_code", "The code is invalid or has expired. Request a new code.");
  }
  let changed = false;
  try {
    const result = await client.auth.updateUser({ password });
    if (result.error) {
      if (!result.error.status || result.error.status >= 500) unavailable();
      throw new RequestError(400, "password_rejected", "Choose a different password and request a new code.");
    }
    changed = true;
    const identity = await requireSetupIdentity(client);
    const finish = await operatorClient().rpc("auth_finish_setup", {
      p_user: identity.user, p_session: identity.session,
    });
    databaseError(finish.error);
  } finally {
    const result = await client.auth.signOut({ scope: changed ? "global" : "local" });
    if (result.error && changed) unavailable();
  }
}

async function requireSetupIdentity(client: Client) {
  const identity = await identityFor(client, false);
  if (!identity) unavailable();
  return identity;
}

export async function changeAccount(actor: Identity, target: string, action: string, request: string) {
  const { error } = await operatorClient().rpc("auth_admin_change", {
    p_actor: actor.user, p_session: actor.session, p_target: target, p_action: action, p_request: request,
  });
  databaseError(error);
}

export async function listAccounts(actor: Identity, offset: number): Promise<AccountRow[]> {
  const result = await operatorClient().rpc("auth_admin_accounts", {
    p_actor: actor.user, p_session: actor.session, p_offset: offset,
  });
  databaseError(result.error);
  if (!Array.isArray(result.data)) unavailable();
  return result.data as unknown as AccountRow[];
}
