
import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { getSupabaseConfig } from "./config";
import type { Database } from "./database.types";

const cookieName = "intellilearn-auth";

export function sessionCookieOptions() {
  return {
    name: cookieName,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
}

export function localSupabaseConfig() {
  const config = getSupabaseConfig();
  const url = new URL(config.url);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.origin !== config.url) {
    throw new Error("FR-01 requires the loopback Supabase API.");
  }
  return config;
}

export function requestAuth(request: NextRequest) {
  const { url, publishableKey } = localSupabaseConfig();
  const pending = new Map<string, Exclude<Parameters<NextResponse["cookies"]["set"]>[0], string>>();
  const headers = new Headers();
  const client = createServerClient<Database>(url, publishableKey, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies, cacheHeaders) {
        for (const { name, value, options } of cookies) {
          request.cookies.set(name, value);
          pending.set(name, { name, value, ...options });
        }
        for (const [name, value] of Object.entries(cacheHeaders)) headers.set(name, value);
      },
    },
  });

  return {
    client,
    clear() {
      for (const { name } of request.cookies.getAll()) {
        if (name === cookieName || name.startsWith(cookieName + ".") || name === cookieName + "-code-verifier") {
          pending.set(name, { ...sessionCookieOptions(), name, value: "", maxAge: 0 });
        }
      }
    },
    apply(response: NextResponse) {
      response.headers.set("Cache-Control", "private, no-store");
      headers.forEach((value, name) => response.headers.set(name, value));
      for (const cookie of pending.values()) response.cookies.set(cookie);
      return response;
    },
  };
}
