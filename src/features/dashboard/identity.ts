import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { destination, pageIdentityContext } from "@/features/auth/server";
import type { Role } from "@/features/auth/paths";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const activeWorkspace = cache(async () => {
  const { identity, context } = await pageIdentityContext();
  if (!identity || !context?.role) redirect(destination(context));
  return { identity, role: context.role };
});

export async function requireDashboardRole(role: Role) {
  const workspace = await activeWorkspace();
  if (workspace.role !== role) redirect("/account/unauthorized");
  return workspace.identity;
}

export const ownDisplayName = cache(async (id: string) => {
  const client = await createServerSupabaseClient();
  const { data, error } = await client.from("profiles").select("full_name").eq("id", id).maybeSingle();
  if (error || !data) throw new Error("Account details are unavailable.");
  return data.full_name;
});
