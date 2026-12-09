import { NextRequest, NextResponse } from "next/server";
import { academicIdentity } from "@/features/academics/server";
import { appOrigin } from "@/features/auth/server";
import { readUuid, RequestError } from "@/features/auth/validation";
import { tutorPilotAllows } from "@/features/ai-tutor/eligibility";
import { tutorLimits } from "@/features/ai-tutor/config";
import {
  conversationHistory, conversations, createConversation, deleteConversation, renameConversation,
  sendTutorMessage, tutorContext, tutorNotFound, tutorUnavailable,
} from "@/features/ai-tutor/server";
import { fields, onlyQuery, readSend, readTitle } from "@/features/ai-tutor/validation";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";

type Route = { params: Promise<{ operation?: string[] }> };

async function handle(request: NextRequest, route: Route) {
  const auth = requestAuth(request);
  const json = (data: unknown, status = 200) => auth.apply(NextResponse.json({ data }, { status }));
  try {
    const identity = await academicIdentity(auth.client, "student");
    const { operation = [] } = await route.params;
    const [resource, id, child] = operation;
    const query = request.nextUrl.searchParams;
    if (request.method === "GET" && resource === "context" && operation.length === 1) {
      onlyQuery(query);
      if (!(await tutorPilotAllows(identity))) {
        throw new RequestError(403, "pilot_access", "AI Tutor is available to approved adult pilot accounts.");
      }
      return json(await tutorContext(identity));
    }
    if (resource !== "conversations" || operation.length > 3) throw tutorNotFound();
    if (request.method === "GET" && !child) {
      onlyQuery(query, "cursor");
      return id
        ? json(await conversationHistory(identity, readUuid(id), query.get("cursor")))
        : json(await conversations(identity, query.get("cursor")));
    }
    onlyQuery(query);
    if (request.method === "POST" && !id) {
      const input = await readJsonBody(request);
      fields(input, ["title", "requestId"]);
      const result = await createConversation(identity, readUuid(input.requestId), input.title === undefined ? "New conversation" : readTitle(input.title));
      return json(result.conversation, result.created ? 201 : 200);
    }
    if (request.method === "POST" && id && child === "messages") {
      const input = await readJsonBody(request, 28 * 1024);
      const result = await sendTutorMessage(identity, readUuid(id), readSend(input, tutorLimits().inputCharacters));
      return json(result.turn, result.status);
    }
    if (request.method === "PATCH" && id && !child) {
      const input = await readJsonBody(request);
      fields(input, ["title"]);
      return json(await renameConversation(identity, readUuid(id), readTitle(input.title)));
    }
    if (request.method === "DELETE" && id && !child) {
      if (request.headers.get("origin") !== appOrigin()) throw new RequestError(403, "invalid_origin", "Submit this request from IntelliLearn AI.");
      await deleteConversation(identity, readUuid(id));
      return auth.apply(new NextResponse(null, { status: 204 }));
    }
    throw tutorNotFound();
  } catch (error) {
    const detail = error instanceof RequestError ? error : tutorUnavailable();
    return auth.apply(NextResponse.json({ error: { code: detail.code, message: detail.message } }, { status: detail.status }));
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
