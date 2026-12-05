
const authenticationMethods = new Set(["login", "signup", "verify", "recover", "reset", "resend", "provision"]);

export class RequestError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function invalid(message: string): never {
  throw new RequestError(400, "invalid_input", message);
}

export function readEmail(value: unknown) {
  if (typeof value !== "string") invalid("Enter a valid email address.");
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid("Enter a valid email address.");
  return email;
}

export function readText(value: unknown, label: string) {
  if (typeof value !== "string") invalid("Enter " + label + ".");
  const text = value.trim();
  if (!text || text.length > 200 || [...text].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) invalid("Enter " + label + " up to 200 characters.");
  return text;
}

export function readPassword(value: unknown, setting: boolean) {
  if (typeof value !== "string" || !value || new TextEncoder().encode(value).length > 72) {
    invalid(setting ? "Use a password between 12 characters and 72 UTF-8 bytes." : "Enter a valid password.");
  }
  if (setting && [...value].length < 12) invalid("Use at least 12 characters for your password.");
  return value;
}

export function readCode(value: unknown) {
  if (typeof value !== "string" || !/^\d{6}$/.test(value.trim())) invalid("Enter the six-digit email code.");
  return value.trim();
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}

export function readUuid(value: unknown) {
  if (!isUuid(value)) invalid("Invalid account or request ID.");
  return value;
}

export function readOffset(value: string | undefined | null) {
  if (value == null) return 0;
  if (!/^\d{1,6}$/.test(value) || Number(value) > 100000) invalid("Invalid page offset.");
  return Number(value);
}

export function authMethod(value: string) {
  return authenticationMethods.has(value);
}
