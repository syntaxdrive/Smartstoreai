import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let authClient: SupabaseClient | null = null;

export function getSupabaseAuthClient(): SupabaseClient {
  const url = (import.meta.env.SUPABASE_URL ?? import.meta.env.VITE_SUPABASE_URL)?.trim();
  const anonKey = (import.meta.env.SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY)?.trim();
  if (!url || !anonKey) {
    throw new Error(
      'Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY.'
    );
  }

  if (!authClient) {
    authClient = createClient(url, anonKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    });
  }
  return authClient;
}
