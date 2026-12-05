export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL to the Supabase API URL.");
  }

  if (!publishableKey?.startsWith("sb_publishable_")) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to a Supabase publishable key.",
    );
  }

  return { url, publishableKey };
}
