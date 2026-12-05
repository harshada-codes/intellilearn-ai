
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requestAuth } from "@/lib/supabase/auth-session";
import {
  appOrigin, beginOnboarding, changeAccount, contextFor, destination,
  enforceLimit, listAccounts, requireIdentity, sendCode, setPassword, unavailable,
} from "@/features/auth/server";
import {
  authMethod, invalid, readCode, readEmail, readOffset, readPassword, readText, readUuid, RequestError,
} from "@/features/auth/validation";

export const runtime = "nodejs";

const checkEmail = { message: "If the request can be completed, check your email for a code." };

function success(data: object) {
  return NextResponse.json({ data });
}

function failure(error: unknown) {
  const known = error instanceof RequestError;
  return NextResponse.json({
    error: known
      ? { code: error.code, message: error.message }
      : { code: "auth_unavailable", message: "Authentication is temporarily unavailable. Try again shortly." },
  }, { status: known ? error.status : 503 });
}

async function readBody(request: NextRequest): Promise<Record<string, unknown>> {
  if (request.headers.get("origin") !== appOrigin()) {
    throw new RequestError(403, "invalid_origin", "Submit this request from IntelliLearn AI.");
  }
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json" || !request.body) {
    invalid("Send the form as JSON.");
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 4096) {
        await reader.cancel();
        invalid("The form is too large.");
      }
      text += decoder.decode(value, { stream: true });
    }
    const parsed: unknown = JSON.parse(text + decoder.decode());
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) invalid("Send a valid form.");
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    invalid("Send a valid form.");
  }
}

type Auth = ReturnType<typeof requestAuth>;
type Route = { params: Promise<{ operation: string }> };

async function processForm(op: string, form: Record<string, unknown>, auth: Auth) {
  if (op === "logout") {
    try {
      const { error } = await auth.client.auth.signOut({ scope: "local" });
      if (error) unavailable();
    } finally {
      auth.clear();
    }
    return success({ redirect: "/auth/login" });
  }

  if (op === "approve" || op === "suspend") {
    const actor = await requireIdentity(auth.client);
    if (op === "approve" && form.verified !== true) invalid("Confirm the manual identity check.");
    if (op === "suspend" && form.confirmed !== true) invalid("Confirm the suspension.");
    await changeAccount(
      actor, readUuid(form.target),
      op === "approve" ? "account_approved" : "account_suspended",
      form.requestId === undefined ? randomUUID() : readUuid(form.requestId),
    );
    return success({ message: op === "approve" ? "Account approved." : "Account suspended." });
  }

  if (!authMethod(op)) throw new RequestError(404, "not_found", "This operation is unavailable.");
  const email = readEmail(form.email);
  if (op === "provision") {
    const actor = await requireIdentity(auth.client);
    if (form.role !== "teacher" && form.role !== "placement_officer") invalid("Choose a staff role.");
    if (form.verified !== true) invalid("Confirm the manual identity check.");
    await enforceLimit(op, actor.user);
    await beginOnboarding({ email, name: readText(form.name, "a name"), role: form.role }, actor);
    return success({ message: "Provisioning recorded. Ask the recipient to check their email." });
  }

  await enforceLimit(op, email);
  switch (op) {
    case "signup": {
      if (form.role !== "student" && form.role !== "recruiter") invalid("Choose Student or Recruiter.");
      const organization = form.role === "recruiter" ? readText(form.organization, "an organization name") : undefined;
      await beginOnboarding({ email, name: readText(form.name, "a name"), role: form.role, organization });
      return success({ ...checkEmail, redirect: "/auth/verify?sent=1" });
    }
    case "login": {
      const { error } = await auth.client.auth.signInWithPassword({ email, password: readPassword(form.password, false) });
      if (error) {
        if (!error.status || error.status >= 500) unavailable();
        if (error.status === 429) throw new RequestError(429, "rate_limited", "Too many attempts. Wait a few minutes and try again.");
        throw new RequestError(401, "invalid_credentials", "Unable to sign in with those details.");
      }
      const context = await contextFor(await requireIdentity(auth.client));
      if (!context) {
        auth.clear();
        throw new RequestError(401, "unauthenticated", "Sign in again to continue.");
      }
      return success({ redirect: destination(context) });
    }
    case "verify":
    case "reset": {
      const password = readPassword(form.password, true);
      if (password !== form.confirmPassword) invalid("The passwords must match.");
      await setPassword(email, readCode(form.code), password, op === "verify" ? "signup" : "recovery");
      auth.clear();
      return success({ redirect: op === "verify" ? "/auth/login?done=setup" : "/auth/login?done=reset" });
    }
    case "resend":
      await sendCode(email, "signup");
      return success(checkEmail);
    case "recover":
      await sendCode(email, "recovery");
      return success({ ...checkEmail, redirect: "/auth/reset-password?sent=1" });
    default:
      throw new RequestError(404, "not_found", "This operation is unavailable.");
  }
}

export async function POST(request: NextRequest, route: Route) {
  const auth = requestAuth(request);
  try {
    const { operation } = await route.params;
    return auth.apply(await processForm(operation, await readBody(request), auth));
  } catch (error) {
    return auth.apply(failure(error));
  }
}

export async function GET(request: NextRequest, route: Route) {
  const auth = requestAuth(request);
  try {
    const { operation } = await route.params;
    if (operation !== "status" && operation !== "accounts") {
      throw new RequestError(404, "not_found", "This operation is unavailable.");
    }
    const actor = await requireIdentity(auth.client);
    if (operation === "accounts") {
      const accounts = await listAccounts(actor, readOffset(request.nextUrl.searchParams.get("offset")));
      return auth.apply(success({ accounts }));
    }
    const context = await contextFor(actor);
    if (!context) throw new RequestError(401, "unauthenticated", "Sign in to continue.");
    return auth.apply(success(context));
  } catch (error) {
    return auth.apply(failure(error));
  }
}
