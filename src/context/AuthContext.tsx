import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  assertSupabaseConfigured,
  extractFriendlyErrorMessage,
  isSchemaMissingError,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabase';
import { verifyServerAdminAccess } from '../services/supabaseService';
import type { UserProfile } from '../types';
import { sanitizeUrl } from '../utils/url';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  emailConfirmed: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  adminSlot: 1 | 2 | 3 | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  schemaMissing: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeUser(sbUser: SupabaseUser): AuthUser {
  const meta = (sbUser.user_metadata ?? {}) as Record<string, unknown>;
  const email = sbUser.email ?? '';
  const displayName = String(
    meta.full_name ?? meta.name ?? (email ? email.split('@')[0] : 'User')
  );
  const photoUrl = sanitizeUrl(String(meta.avatar_url ?? meta.picture ?? ''));
  return {
    uid: sbUser.id,
    email,
    displayName,
    photoUrl,
    emailConfirmed: Boolean(sbUser.email_confirmed_at),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminSlot, setAdminSlot] = useState<1 | 2 | 3 | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const syncUserState = useCallback(async (sbUser: SupabaseUser | null) => {
    if (!sbUser) {
      setUser(null);
      setProfile(null);
      setIsAdmin(false);
      setAdminSlot(null);
      setAuthReady(true);
      return;
    }

    const normalized = normalizeUser(sbUser);
    setUser(normalized);

    try {
      // Authoritative server-side verification against Supabase PostgreSQL (3-slot allowlist RPC / RLS)
      const verification = await verifyServerAdminAccess();
      const verifiedAdmin = verification.isAdmin && normalized.emailConfirmed;

      const { data: row, error: profileErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', sbUser.id)
        .maybeSingle();

      if (profileErr && isSchemaMissingError(profileErr)) {
        setSchemaMissing(true);
      } else {
        setSchemaMissing(false);
      }

      // Never trust client-side email checks alone if the server did not authorize this session.
      const finalAdmin =
        verification.source === 'rpc'
          ? verifiedAdmin
          : verifiedAdmin || (normalized.emailConfirmed && row?.role === 'admin');

      setIsAdmin(finalAdmin);
      setAdminSlot(finalAdmin ? verification.slot : null);

      if (row) {
        setProfile({
          uid: normalized.uid,
          displayName: String(row.display_name || normalized.displayName),
          email: String(row.email || normalized.email),
          photoUrl: sanitizeUrl(String(row.photo_url || normalized.photoUrl)),
          title: String(row.title || (finalAdmin ? 'Event Administrator' : 'Participant')),
          role: finalAdmin ? 'admin' : 'participant',
          createdAt: row.created_at ? new Date(String(row.created_at)) : null,
          updatedAt: row.updated_at ? new Date(String(row.updated_at)) : null,
        });
      } else {
        setProfile({
          uid: normalized.uid,
          displayName: verification.displayName || normalized.displayName,
          email: normalized.email,
          photoUrl: normalized.photoUrl,
          title: finalAdmin ? 'Event Administrator' : 'Participant',
          role: finalAdmin ? 'admin' : 'participant',
        });
      }
    } catch {
      // Fail closed: never grant admin access when server verification fails
      setIsAdmin(false);
      setAdminSlot(null);
      setProfile({
        uid: normalized.uid,
        displayName: normalized.displayName,
        email: normalized.email,
        photoUrl: normalized.photoUrl,
        title: 'Participant',
        role: 'participant',
      });
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthReady(true);
      return;
    }

    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        void syncUserState(data.session?.user ?? null);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        void syncUserState(session?.user ?? null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [syncUserState]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      assertSupabaseConfigured();
      setAuthBusy(true);
      setAuthError(null);
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        await syncUserState(data.user ?? null);
      } catch (err) {
        const msg = extractFriendlyErrorMessage(err, 'Sign in failed. Please try again.');
        setAuthError(msg);
        throw err;
      } finally {
        setAuthBusy(false);
      }
    },
    [syncUserState]
  );

  const signOut = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await supabase.auth.signOut();
      setUser(null);
      setProfile(null);
      setIsAdmin(false);
      setAdminSlot(null);
    } catch (err) {
      setAuthError(extractFriendlyErrorMessage(err, 'Failed to sign out.'));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase.auth.getUser();
    await syncUserState(data.user ?? null);
  }, [syncUserState]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAdmin,
        adminSlot,
        authReady,
        authBusy,
        authError,
        schemaMissing,
        signInWithEmail,
        signOut,
        refreshProfile,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
