import { createClient, SupabaseClient } from "@supabase/supabase-js";

let supabaseClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (supabaseClient) {
    return supabaseClient;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and " +
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see frontend/.env.example). " +
        "These are baked in at build time, so rebuild after setting them."
    );
  }

  // Catch a leftover placeholder or a value that isn't a real Supabase URL
  // before createClient silently builds a client that only fails later at
  // fetch time with an opaque "Failed to fetch".
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(url)) {
    throw new Error(
      `NEXT_PUBLIC_SUPABASE_URL ("${url}") doesn't look like a Supabase ` +
        "project URL (expected https://<project>.supabase.co)."
    );
  }

  supabaseClient = createClient(url, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return supabaseClient;
}