import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let authClient: SupabaseClient | null = null;

function cleanEnv(val?: string): string {
  return (val || '').trim().replace(/^["']|["']$/g, '').trim();
}

function getSupabaseAuthEnv(): { url: string; anonKey: string } {
  const url = cleanEnv(import.meta.env.SUPABASE_URL) || cleanEnv(import.meta.env.VITE_SUPABASE_URL);
  const anonKey =
    cleanEnv(import.meta.env.SUPABASE_ANON_KEY) || cleanEnv(import.meta.env.VITE_SUPABASE_ANON_KEY);
  return { url, anonKey };
}

export function isSupabaseAuthClientConfigured(): boolean {
  const { url, anonKey } = getSupabaseAuthEnv();
  return Boolean(url && anonKey);
}

export function getSupabaseAuthClient(): SupabaseClient {
  const { url, anonKey } = getSupabaseAuthEnv();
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
