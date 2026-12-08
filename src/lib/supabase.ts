import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnvConfig {
  url: string;
  anonKey: string;
  isConfigured: boolean;
}

export function getSupabaseEnvConfig(): SupabaseEnvConfig {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';
  return {
    url,
    anonKey,
    isConfigured: url.startsWith('https://') && anonKey.length > 0,
  };
}

const config = getSupabaseEnvConfig();

export const isSupabaseConfigured = config.isConfigured;

export const supabase: SupabaseClient = createClient(
  config.isConfigured ? config.url : 'https://placeholder.supabase.co',
  config.isConfigured ? config.anonKey : 'placeholder-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

export function assertSupabaseConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.'
    );
  }
}

interface SupabaseLikeError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  status?: number;
}

function asSupabaseError(err: unknown): SupabaseLikeError {
  if (typeof err === 'object' && err !== null) {
    return err as SupabaseLikeError;
  }
  return {};
}

export function isSchemaMissingError(err: unknown): boolean {
  const e = asSupabaseError(err);
  const msg = (e.message ?? '').toLowerCase();
  return (
    e.code === 'PGRST205' ||
    e.code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

export function isMissingColumnError(err: unknown): boolean {
  const e = asSupabaseError(err);
  const msg = (e.message ?? '').toLowerCase();
  return (
    e.code === '42703' ||
    e.code === 'PGRST204' ||
    (msg.includes('column') && msg.includes('does not exist')) ||
    msg.includes('could not find the')
  );
}

export function isRpcMissingError(err: unknown): boolean {
  const e = asSupabaseError(err);
  const msg = (e.message ?? '').toLowerCase();
  return (
    e.code === 'PGRST202' ||
    e.code === '42883' ||
    msg.includes('could not find the function') ||
    (msg.includes('function') && msg.includes('does not exist'))
  );
}

export function extractFriendlyErrorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  if (!err) return fallback;

  const e = asSupabaseError(err);
  const raw = err instanceof Error ? err.message : String(e.message ?? '');
  const lower = raw.toLowerCase();

  if (isSchemaMissingError(err)) {
    return 'Supabase is connected, but the database tables have not been created yet. Run supabase/migrations/001_initial_schema.sql in your Supabase SQL Editor first.';
  }

  if (e.code === '42501' || lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'Permission denied by database security policy. Verify you are signed in with an authorized administrator account.';
  }

  if (e.code === '23505' || lower.includes('duplicate key')) {
    return 'A record with that unique value (such as team code, email, or podium position) already exists.';
  }

  if (e.code === '23514' || lower.includes('violates check constraint')) {
    return 'One or more fields fall outside the allowed format or range. Please review your entries.';
  }

  if (e.code === '22P02' || lower.includes('invalid input syntax')) {
    return 'Invalid input format detected. Please check dates, numbers, or IDs and try again.';
  }

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please double-check your credentials.';
  }

  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address using the verification link sent to your inbox before signing in.';
  }

  if (lower.includes('user already registered')) {
    return 'An account with this email already exists. Switch to Sign In instead.';
  }

  if (lower.includes('password should be at least')) {
    return 'Password must be at least 6 characters long.';
  }

  if (lower.includes('provider is not enabled')) {
    return 'This sign-in provider is not enabled in your Supabase Authentication settings.';
  }

  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Unable to reach Supabase right now. Check your internet connection and project URL.';
  }

  if (raw.trim().length > 0 && raw.length < 220) {
    return raw;
  }

  return fallback;
}
