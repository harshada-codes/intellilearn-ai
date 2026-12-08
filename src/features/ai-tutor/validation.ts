import "server-only";

import { invalid, readUuid } from "@/features/auth/validation";
import { tutorActions, type ContextChoice, type TutorAction } from "./model";

export function fields(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some((field) => !allowed.includes(field))) invalid("Unexpected field.");
}

function boundedText(value: unknown, limit: number, label: string, multiline = false) {
  if (typeof value !== "string") invalid("Enter " + label + ".");
  const text = value.trim();
  if (!text || [...text].length > limit || /\p{Cs}/u.test(text) || [...text].some((char) =>
    (char < " " && !(multiline && "\t\r\n".includes(char))) || char === "\u007f")) {
    invalid("Enter " + label + " up to " + limit + " characters.");
  }
  return text;
}

export function readTitle(value: unknown) {
  return boundedText(value, 80, "a conversation title");
}

export function readSend(input: Record<string, unknown>, inputCharacters: number) {
  fields(input, ["text", "action", "requestId", "context"]);
  const { action, context } = input;
  if (typeof action !== "string" || !Object.hasOwn(tutorActions, action)) invalid("Select a tutoring action.");
  if (!context || typeof context !== "object" || Array.isArray(context)) invalid("Select a context option.");
  const choice = context as Record<string, unknown>;
  let selection: ContextChoice;
  if (choice.mode === "general") {
    fields(choice, ["mode"]);
    selection = { mode: "general" };
  } else {
    fields(choice, ["mode", "registrationId", "includeWeakArea"]);
    if (choice.mode !== "subject" || typeof choice.includeWeakArea !== "boolean") invalid("Select current subject options.");
    selection = { mode: "subject", registrationId: readUuid(choice.registrationId).toLowerCase(), includeWeakArea: choice.includeWeakArea };
  }
  return {
    requestId: readUuid(input.requestId).toLowerCase(),
    text: boundedText(input.text, inputCharacters, "an academic question", true),
    action: action as TutorAction,
    context: selection,
  };
}

export function onlyQuery(query: URLSearchParams, ...allowed: string[]) {
  const keys = [...query.keys()];
  if (new Set(keys).size !== keys.length || keys.some((key) => !allowed.includes(key))) invalid("Unexpected query parameter.");
}

export function encodeCursor(value: string) {
  return Buffer.from(value).toString("base64url");
}

export function readCursor(value: string | null) {
  if (value === null) return null;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(value)) invalid("Invalid page cursor.");
  return Buffer.from(value, "base64url").toString("utf-8");
}
