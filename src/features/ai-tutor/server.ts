import "server-only";

import { createHmac } from "node:crypto";
import { operatorClient, type Identity } from "@/features/auth/server";
import { invalid, isUuid, RequestError } from "@/features/auth/validation";
import { readWeakAreas } from "@/features/weak-areas/server";
import type { WeakAreaResult } from "@/features/weak-areas/model";
import type { Json } from "@/lib/supabase/database.types";
import { academicContextEnabled, geminiSettings, tutorLimits, tutorPilotAllows } from "./config";
import { generateTutorReply, generationError } from "./provider";
import {
  generationErrors, type ContextChoice, type ContextUsed, type Conversation, type ConversationList, type GenerationErrorCode,
  type History, type SubjectChoice, type TutorContext, type Turn,
} from "./model";
import { encodeCursor, readCursor, type readSend } from "./validation";

const conflictMessages: Record<string, string> = {
  request_conflict: "This request ID was already used for a different operation.",
  conversation_limit: "Delete an old conversation before starting another.",
  turn_limit: "This conversation is full. Continue in a new conversation.",
  generation_pending: "Wait for your current Tutor request to finish.",
  generation_expired: "This generation has expired. Send a new request.",
};

export function tutorUnavailable() {
  return new RequestError(503, "tutor_unavailable", "Tutor storage is temporarily unavailable. Try again.");
}

export function tutorNotFound() {
  return new RequestError(404, "conversation_not_found", "This conversation is unavailable.");
}

export function requirePilot(identity: Identity) {
  if (!tutorPilotAllows(identity.user)) {
    throw new RequestError(403, "pilot_access", "AI Tutor is available to approved adult pilot accounts.");
  }
}

async function operation<T>(identity: Identity, action: string, conversation = "", input: Json = {}) {
  const { data, error } = await operatorClient().rpc("ai_tutor_operation", {
    p_actor: identity.user, p_session: identity.session, p_operation: action,
    p_conversation: conversation || identity.user, p_input: input,
  });
  if (error) {
    if (error.code === "42501") throw new RequestError(403, "forbidden", "You do not have access to this Tutor operation.");
    if (error.code === "P0002") throw tutorNotFound();
    if (error.code === "P0001" && error.message === "tutor_rate_limit") {
      throw new RequestError(429, "tutor_rate_limit", "You have reached a Tutor request limit. Try again later.");
    }
    if (error.code === "23514" && Object.hasOwn(conflictMessages, error.message)) {
      throw new RequestError(409, error.message, conflictMessages[error.message]);
    }
    if (error.code === "23505") throw new RequestError(409, "request_conflict", conflictMessages.request_conflict);
    throw tutorUnavailable();
  }
  return data as T;
}

function fingerprint(value: unknown) {
  const secret = process.env.AUTH_RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) throw tutorUnavailable();
  return createHmac("sha256", secret).update("fr07:").update(JSON.stringify(value)).digest("hex");
}

export async function conversations(identity: Identity, cursor: string | null): Promise<ConversationList> {
  const decoded = readCursor(cursor);
  const [cursorTime, cursorId, extra] = decoded?.split("|") ?? [];
  if (decoded !== null && (!cursorTime || !/^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/.test(cursorTime)
    || Number.isNaN(Date.parse(cursorTime)) || !isUuid(cursorId) || extra !== undefined)) invalid("Invalid page cursor.");
  const list = await operation<Conversation[]>(identity, "list", "", { cursorTime, cursorId });
  const items = list.slice(0, 20);
  const last = items.at(-1);
  return { items, nextCursor: list.length > 20 && last ? encodeCursor(last.updatedAt + "|" + last.id) : null };
}

export function createConversation(identity: Identity, requestId: string, title: string) {
  return operation<{ created: boolean; conversation: Conversation }>(identity, "create", "", {
    requestId, title, digest: fingerprint(title),
  });
}

export async function conversationHistory(identity: Identity, id: string, cursor: string | null): Promise<History> {
  const decoded = readCursor(cursor);
  if (decoded !== null && !/^(?:[1-9]\d?|100)$/.test(decoded)) invalid("Invalid page cursor.");
  const { conversation, messages } = await operation<Omit<History, "nextCursor">>(
    identity, "history", id, { beforeTurn: decoded ? Number(decoded) : undefined },
  );
  const visible = messages.slice(-20);
  return { conversation, messages: visible, nextCursor: messages.length > 20 ? encodeCursor(String(visible[0].turn)) : null };
}

export function renameConversation(identity: Identity, id: string, title: string) {
  return operation<Conversation>(identity, "rename", id, { title });
}

export function deleteConversation(identity: Identity, id: string) {
  return operation<boolean>(identity, "delete", id);
}

type Registration = Omit<SubjectChoice, "guidance">;

async function weakFindings(identity: Identity) {
  try {
    const result = await readWeakAreas(identity);
    return new Map(result.items.map((item) => [item.registrationId, item]));
  } catch (error) {
    if (error instanceof RequestError && error.status === 503) return new Map<string, WeakAreaResult>();
    throw error;
  }
}

function guidance(result: WeakAreaResult | undefined): SubjectChoice["guidance"] {
  if (result?.status === "weak") return "weak";
  return result?.status === "target_met" ? "available" : "unavailable";
}

export async function tutorContext(identity: Identity): Promise<TutorContext> {
  if (!academicContextEnabled()) return { enabled: false, subjects: [] };
  const [registrations, results] = await Promise.all([
    operation<Registration[]>(identity, "context"), weakFindings(identity),
  ]);
  return { enabled: true, subjects: registrations.map((entry) => ({ ...entry, guidance: guidance(results.get(entry.registrationId)) })) };
}

async function selectContext(identity: Identity, choice: ContextChoice) {
  const general = { used: "general" as ContextUsed, projection: null, scope: "general" };
  if (choice.mode === "general") return general;
  if (!academicContextEnabled()) {
    throw new RequestError(403, "context_disabled", "Academic context is disabled. Choose General tutoring.");
  }
  const registrations = await operation<Registration[]>(identity, "context");
  const entry = registrations.find(({ registrationId }) => registrationId === choice.registrationId);
  if (!entry) throw new RequestError(409, "stale_context", "The subject is no longer available. Refresh the selection or choose General.");
  const result = choice.includeWeakArea ? (await weakFindings(identity)).get(entry.registrationId) : undefined;
  if (choice.includeWeakArea && guidance(result) === "unavailable") return general;
  const weak = result?.status === "weak";
  const projection = {
    subject: entry.subject,
    semester: entry.semester,
    ...(weak ? { revision: "Start with foundational revision" as const } : {}),
  };
  return {
    used: (weak ? "weak" : "subject") as ContextUsed,
    projection,
    scope: fingerprint([entry, projection, result?.target?.version, result?.evidence?.revision]),
  };
}

function privateText(value: string, identifiers: string[]) {
  const normalized = value.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ");
  if (/\b[^\s@]+@[^\s@]+\.[^\s@]+\b|\b[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b|\b(?:prn|enrollment (?:number|no)|roll (?:number|no))\s*[:#-]?\s*[a-z0-9-]*\d|\b(?:aiza[a-z0-9_-]{12,}|sb_secret_[a-z0-9_-]+|bearer\s+[a-z0-9._-]{12,})\b/iu.test(normalized)) return true;
  const words = normalized.split(/[^\p{L}\p{N}]+/u);
  return identifiers.some((identifier) => {
    const clean = identifier.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, " ");
    return clean.length >= 3 && (words.includes(clean) || (/[^\p{L}\p{N}]/u.test(clean) && normalized.includes(clean)));
  });
}

type BeginResult = { started: true; history: { question: string; answer: string }[] } | { started: false; turn: Turn };

export function completedTurn(turn: Turn, initial = false) {
  const { status, errorCode } = turn.assistantMessage;
  if (status === "failed" || status === "blocked") {
    throw generationError(errorCode && Object.hasOwn(generationErrors, errorCode) ? errorCode as GenerationErrorCode : "provider_unavailable");
  }
  return { turn, status: status === "pending" ? 202 : initial ? 201 : 200 };
}

export async function sendTutorMessage(identity: Identity, id: string, request: ReturnType<typeof readSend>) {
  const digest = fingerprint(request);
  const reference = { requestId: request.requestId, digest };
  const replay = await operation<Turn | null>(identity, "replay", id, reference);
  if (replay) return completedTurn(replay);

  const settings = geminiSettings();
  if (!settings) throw generationError("provider_setup");
  const limits = tutorLimits();
  const [selected, identifiers] = await Promise.all([
    selectContext(identity, request.context), operation<string[]>(identity, "private_identifiers"),
  ]);
  if (privateText(request.text, identifiers) || (selected.projection && privateText(selected.projection.subject, identifiers))) {
    throw new RequestError(422, "private_information", "Remove personal identifiers or credentials before sending.");
  }

  const attempt = await operation<BeginResult>(identity, "begin", id, {
    ...reference, text: request.text, model: settings.model, contextUsed: selected.used, contextScope: selected.scope,
    perMinute: limits.perMinute, perDay: limits.perDay, leaseSeconds: Math.ceil(limits.timeoutMs / 1000) + 15,
  });
  if (!attempt.started) return completedTurn(attempt.turn);

  let result;
  try {
    result = await generateTutorReply(settings, limits, {
      text: request.text, action: request.action, academic: selected.projection,
      history: attempt.history.filter(({ question, answer }) => !privateText(question, identifiers) && !privateText(answer, identifiers)),
    });
  } catch (error) {
    const code = error instanceof RequestError && Object.hasOwn(generationErrors, error.code) ? error.code : "provider_unavailable";
    await operation<Turn>(identity, "finish", id, {
      requestId: request.requestId, status: code === "provider_blocked" ? "blocked" : "failed", errorCode: code,
    });
    throw generationError(code as GenerationErrorCode);
  }
  const turn = await operation<Turn>(identity, "finish", id, {
    requestId: request.requestId, status: "completed", content: result.markdown, modelVersion: result.modelVersion,
  });
  return completedTurn(turn, true);
}
