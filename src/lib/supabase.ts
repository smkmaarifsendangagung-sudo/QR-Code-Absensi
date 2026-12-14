import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawSupabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const rawSupabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
const rawSheetsWebhookUrl = (import.meta.env.VITE_SHEETS_WEBHOOK_URL ?? '').trim();

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const SUPABASE_URL = rawSupabaseUrl;
export const SUPABASE_ANON_KEY = rawSupabaseAnonKey;
export const SHEETS_WEBHOOK_URL = rawSheetsWebhookUrl;

export const isSupabaseConfigured =
  isValidHttpUrl(rawSupabaseUrl) &&
  rawSupabaseAnonKey.length > 10 &&
  !rawSupabaseUrl.includes('your-project-id');

export const isSheetsWebhookConfigured =
  isValidHttpUrl(rawSheetsWebhookUrl) &&
  !rawSheetsWebhookUrl.includes('your-script-id');

/**
 * Defensive Supabase client initialization:
 * Never crashes or renders a blank screen when Vite env vars are missing.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawSupabaseUrl, rawSupabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null;

export interface EnvDiagnostics {
  supabaseConfigured: boolean;
  supabaseUrlPresent: boolean;
  supabaseKeyPresent: boolean;
  sheetsWebhookConfigured: boolean;
  maskedSupabaseUrl: string;
  maskedWebhookUrl: string;
}

export function getEnvDiagnostics(): EnvDiagnostics {
  return {
    supabaseConfigured: isSupabaseConfigured,
    supabaseUrlPresent: Boolean(rawSupabaseUrl),
    supabaseKeyPresent: Boolean(rawSupabaseAnonKey),
    sheetsWebhookConfigured: isSheetsWebhookConfigured,
    maskedSupabaseUrl: isSupabaseConfigured
      ? new URL(rawSupabaseUrl).hostname
      : 'Belum diatur',
    maskedWebhookUrl: isSheetsWebhookConfigured
      ? `${rawSheetsWebhookUrl.slice(0, 42)}...`
      : 'Belum diatur',
  };
}
