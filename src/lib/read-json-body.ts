import "server-only";

import type { NextRequest } from "next/server";
import { appOrigin } from "@/features/auth/server";
import { invalid, RequestError } from "@/features/auth/validation";

export async function readJsonBody(
  request: NextRequest, maxBytes = 4096, oversizedMessage = "The Tutor request is too large.",
): Promise<Record<string, unknown>> {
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
      if (total > maxBytes) {
        await reader.cancel();
        if (maxBytes !== 4096) throw new RequestError(413, "body_too_large", oversizedMessage);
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
