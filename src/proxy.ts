
import { NextResponse, type NextRequest } from "next/server";
import { requestAuth } from "@/lib/supabase/auth-session";

export async function proxy(request: NextRequest) {
  const auth = requestAuth(request);
  await auth.client.auth.getClaims();
  return auth.apply(NextResponse.next({ request }));
}

export const config = { matcher: ["/account/:path*", "/auth/:path*"] };
