import { NextRequest, NextResponse } from "next/server";
import { academicIdentity } from "@/features/academics/server";
import { RequestError, readUuid } from "@/features/auth/validation";
import { learningNotFound, learningOperation, learningUnavailable } from "@/features/personalized-learning/server";
import { onlyQuery, planInput, resourceInput, taskInput } from "@/features/personalized-learning/validation";
import { readJsonBody } from "@/lib/read-json-body";
import { requestAuth } from "@/lib/supabase/auth-session";

export const runtime = "nodejs";
type Route = { params: Promise<{ operation?: string[] }> };
type Saved = { id: string; created: boolean; requestId?: string };

async function handle(request: NextRequest, route: Route) {
  const auth = requestAuth(request);
  const json = (data: unknown, status = 200) => auth.apply(NextResponse.json({ data }, { status }));
  try {
    const { operation = [] } = await route.params;
    const [resource, id, child, task] = operation;
    const query = request.nextUrl.searchParams;
    const role = resource === "admin" ? "administrator" : "student";
    const identity = await academicIdentity(auth.client, role);
    const run = (action: string, input?: Parameters<typeof learningOperation>[3], requestId?: string) =>
      learningOperation(identity, role, action, input, requestId);
    const save = async (action: string, input: Parameters<typeof learningOperation>[3], requestId: string) => {
      const { created, ...result } = await learningOperation<Saved>(identity, role, action, input, requestId);
      return json(result, created ? 201 : 200);
    };
    const cursor = () => query.has("cursor") ? readUuid(query.get("cursor")) : null;

    if (role === "administrator" && id === "resources" && operation.length === 2) {
      if (request.method === "GET") {
        onlyQuery(query, "subjectId", "cursor");
        return json(await run("list", { subjectId: readUuid(query.get("subjectId")), cursor: cursor() }));
      }
      if (request.method === "POST") {
        onlyQuery(query);
        const { action, input, requestId } = resourceInput(await readJsonBody(request));
        return await save(action, input, requestId);
      }
    }
    if (resource === "recommendations" && request.method === "GET" && operation.length === 1) {
      onlyQuery(query);
      return json(await run("recommendations"));
    }
    if (resource === "plans") {
      if (request.method === "GET" && !child) {
        onlyQuery(query, ...(id ? [] : ["cursor"]));
        return id ? json(await run("detail", { planId: readUuid(id) })) : json(await run("list", { cursor: cursor() }));
      }
      if (request.method === "POST" && operation.length === 1) {
        onlyQuery(query);
        const { input, requestId } = planInput(await readJsonBody(request));
        return await save("generate", input, requestId);
      }
      if (request.method === "PATCH" && id && child === "tasks" && task && operation.length === 4) {
        onlyQuery(query);
        const { input, requestId } = taskInput(id, task, await readJsonBody(request));
        return json(await run("complete", input, requestId));
      }
    }
    throw learningNotFound();
  } catch (error) {
    const detail = error instanceof RequestError ? error : learningUnavailable();
    return auth.apply(NextResponse.json({ error: { code: detail.code, message: detail.message } }, { status: detail.status }));
  }
}

export { handle as GET, handle as POST, handle as PATCH };
