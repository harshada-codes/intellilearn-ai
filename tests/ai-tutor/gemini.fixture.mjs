import { appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import process from "node:process";

const { URL, Response } = globalThis;

const workdir = process.env.INTELLILEARN_TEST_WORKDIR;
if (!process.env.INTELLILEARN_TEST_PROJECT?.startsWith("intellilearn-auth-check-") || !workdir) {
  throw new Error("Gemini fixture requires a disposable local test project.");
}

const upstream = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.origin !== "https://generativelanguage.googleapis.com") return upstream(input, init);
  const body = JSON.parse(String(init.body));
  const last = body.contents?.at(-1)?.parts?.[0]?.text;
  const question = JSON.parse(last ?? "{}").question ?? "";
  appendFileSync(join(workdir, "tutor-provider.ndjson"), JSON.stringify({ path: url.pathname, body, question }) + "\n");
  const status = (code, message) => Response.json({ error: { code, message, status: "FIXTURE" } }, { status: code });
  if (question.includes("fixture invalid key")) return status(400, "API key not valid. API_KEY_INVALID");
  if (question.includes("fixture missing model")) return status(404, "Model unavailable");
  if (question.includes("fixture outage")) return status(503, "Fixture overload");
  if (question.includes("fixture quota")) return status(429, "Fixture quota");
  if (question.includes("fixture timeout")) await setTimeout(30_000, null, { signal: init.signal });
  if (question.includes("fixture large prompt")) return Response.json({ totalTokens: 100_000 });
  if (url.pathname.endsWith(":countTokens")) return Response.json({ totalTokens: 400 });
  if (!url.pathname.endsWith(":generateContent")) return status(400, "Unexpected fixture endpoint");
  while (question.includes("fixture hold") && !existsSync(join(workdir, "tutor-release"))) {
    await setTimeout(40, null, { signal: init.signal });
  }
  const response = "### Fixture concept\n\n- A test-only example\n\n" +
    "<script>window.tutorScriptRan = true</script>\n\n" +
    "[untrusted link](https://example.test) ![image](https://example.test/image.png)\n\n" +
    "\x60\x60\x60js\nconst example = 1;\n\x60\x60\x60";
  return Response.json({
    candidates: [{
      finishReason: question.includes("fixture blocked") ? "SAFETY" : "STOP",
      content: { role: "model", parts: [{ text: question.includes("fixture bad output") ? "{}" : JSON.stringify({ markdown: response }) }] },
    }],
    usageMetadata: { promptTokenCount: 400, candidatesTokenCount: question.includes("fixture long output") ? 2050 : 200, thoughtsTokenCount: 2 },
    modelVersion: "gemini-3.5-flash-lite-fixture",
  });
};
