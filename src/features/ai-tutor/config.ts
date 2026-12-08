import "server-only";

import { isUuid, RequestError } from "@/features/auth/validation";

export const defaultModel = "gemini-3.5-flash-lite";

function integerSetting(value: string | undefined, fallback: number, maximum: number, minimum = 1) {
  if (value == null || value === "") return fallback;
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < minimum || number > maximum) {
    throw new RequestError(503, "tutor_configuration", "The Tutor limits are misconfigured. Contact the pilot operator.");
  }
  return number;
}

export function tutorLimits() {
  return {
    inputCharacters: integerSetting(process.env.INTELLILEARN_TUTOR_INPUT_CHARS, 4000, 4000),
    outputTokens: integerSetting(process.env.INTELLILEARN_TUTOR_OUTPUT_TOKENS, 2048, 8192),
    inputTokens: integerSetting(process.env.INTELLILEARN_TUTOR_INPUT_TOKENS, 6000, 16000, 512),
    historyPairs: Math.floor(integerSetting(process.env.INTELLILEARN_TUTOR_HISTORY_MESSAGES, 10, 10, 0) / 2),
    perMinute: integerSetting(process.env.INTELLILEARN_TUTOR_REQUESTS_PER_MINUTE, 3, 20),
    perDay: integerSetting(process.env.INTELLILEARN_TUTOR_REQUESTS_PER_DAY, 30, 200),
    timeoutMs: integerSetting(process.env.INTELLILEARN_TUTOR_TIMEOUT_MS, 45000, 120000, 1000),
  };
}

export function tutorPilotAllows(user: string) {
  const members = (process.env.INTELLILEARN_TUTOR_ALLOWED_STUDENTS ?? "").split(",").map((value) => value.trim().toLowerCase());
  return members.every(isUuid) && members.includes(user.toLowerCase());
}

export function academicContextEnabled() {
  return process.env.INTELLILEARN_TUTOR_ACADEMIC_CONTEXT === "authorized-paid"
    && process.env.INTELLILEARN_TUTOR_PROVIDER_TIER === "paid-approved";
}

export function geminiSettings() {
  const key = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_TUTOR_MODEL?.trim() || defaultModel;
  const tier = process.env.INTELLILEARN_TUTOR_PROVIDER_TIER;
  if (!key || !/^gemini-[a-z0-9.-]{1,70}$/.test(model) || (tier !== "free-demo" && tier !== "paid-approved")) {
    return null;
  }
  return { key, model };
}
