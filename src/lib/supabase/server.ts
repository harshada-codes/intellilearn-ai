
import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { localSupabaseConfig, sessionCookieOptions } from "./auth-session";
import type { Database } from "./database.types";

export async function createServerSupabaseClient() {
  const { url, publishableKey } = localSupabaseConfig();
  const cookieStore = await cookies();
  return createServerClient<Database>(url, publishableKey, {
    cookieOptions: sessionCookieOptions(),
    cookies: { getAll: () => cookieStore.getAll() },
  });
}
