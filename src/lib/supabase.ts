import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function isValidEnvValue(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("placeholder") ||
    lower.includes("your-project") ||
    lower.includes("your_supabase") ||
    lower === "your-anon-key"
  ) {
    return false;
  }
  return true;
}

export const isCloudMirrorConfigured: boolean =
  isValidEnvValue(url) &&
  /^https?:\/\//i.test(url.trim()) &&
  isValidEnvValue(anonKey);

export const isSupabaseConfigured = isCloudMirrorConfigured;

export const supabase: SupabaseClient | null = isCloudMirrorConfigured
  ? createClient(url!.trim(), anonKey!.trim(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
