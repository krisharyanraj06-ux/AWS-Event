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
import { BOOTSTRAP_ADMIN_EMAIL, type UserProfile } from '../types';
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
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  schemaMissing: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    fullName: string
  ) => Promise<{ needsEmailConfirmation: boolean }>;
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
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const syncUserState = useCallback(async (sbUser: SupabaseUser | null) => {
    if (!sbUser) {
      setUser(null);
      setProfile(null);
      setIsAdmin(false);
      setAuthReady(true);
      return;
    }

    const normalized = normalizeUser(sbUser);
    setUser(normalized);

    const isBootstrapOwner =
      normalized.emailConfirmed &&
      normalized.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

    try {
      const { data: row, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', sbUser.id)
        .maybeSingle();

      if (error) {
        if (isSchemaMissingError(error)) {
          setSchemaMissing(true);
        }
        setIsAdmin(isBootstrapOwner);
        setProfile({
          uid: normalized.uid,
          displayName: normalized.displayName,
          email: normalized.email,
          photoUrl: normalized.photoUrl,
          title: isBootstrapOwner ? 'Event Administrator' : 'Participant',
          role: isBootstrapOwner ? 'admin' : 'participant',
        });
        return;
      }

      setSchemaMissing(false);

      if (row) {
        const dbRole = row.role === 'admin' ? 'admin' : 'participant';
        const adminFlag = isBootstrapOwner || dbRole === 'admin';
        setIsAdmin(adminFlag);
        setProfile({
          uid: normalized.uid,
          displayName: String(row.display_name || normalized.displayName),
          email: String(row.email || normalized.email),
          photoUrl: sanitizeUrl(String(row.photo_url || normalized.photoUrl)),
          title: String(row.title || (adminFlag ? 'Event Administrator' : 'Participant')),
          role: adminFlag ? 'admin' : 'participant',
          createdAt: row.created_at ? new Date(String(row.created_at)) : null,
          updatedAt: row.updated_at ? new Date(String(row.updated_at)) : null,
        });

        // If owner signed up before bootstrap trigger promoted them, sync profile role
        if (isBootstrapOwner && dbRole !== 'admin') {
          void supabase
            .from('profiles')
            .update({ role: 'admin', title: 'Event Administrator' })
            .eq('id', sbUser.id);
        }
      } else {
        // Attempt to insert initial profile row (RLS enforces participant unless is_admin())
        const initialRole = isBootstrapOwner ? 'admin' : 'participant';
        const initialTitle = isBootstrapOwner ? 'Event Administrator' : 'Participant';
        await supabase.from('profiles').insert({
          id: normalized.uid,
          email: normalized.email.slice(0, 160),
          display_name: normalized.displayName.slice(0, 100),
          photo_url: normalized.photoUrl.slice(0, 500),
          title: initialTitle,
          role: initialRole,
        });
        setIsAdmin(isBootstrapOwner);
        setProfile({
          uid: normalized.uid,
          displayName: normalized.displayName,
          email: normalized.email,
          photoUrl: normalized.photoUrl,
          title: initialTitle,
          role: initialRole,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
    } catch {
      setIsAdmin(isBootstrapOwner);
      setProfile({
        uid: normalized.uid,
        displayName: normalized.displayName,
        email: normalized.email,
        photoUrl: normalized.photoUrl,
        title: isBootstrapOwner ? 'Event Administrator' : 'Participant',
        role: isBootstrapOwner ? 'admin' : 'participant',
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

  const signUpWithEmail = useCallback(
    async (
      email: string,
      password: string,
      fullName: string
    ): Promise<{ needsEmailConfirmation: boolean }> => {
      assertSupabaseConfigured();
      setAuthBusy(true);
      setAuthError(null);
      try {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim().slice(0, 100),
            },
          },
        });
        if (error) throw error;
        if (data.session?.user) {
          await syncUserState(data.session.user);
          return { needsEmailConfirmation: false };
        }
        return { needsEmailConfirmation: true };
      } catch (err) {
        const msg = extractFriendlyErrorMessage(err, 'Could not create account.');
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
        authReady,
        authBusy,
        authError,
        schemaMissing,
        signInWithEmail,
        signUpWithEmail,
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
