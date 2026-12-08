import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BRAND_ASSETS, MAX_ADMIN_ACCOUNTS } from '../types';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function AdminLoginPage() {
  useDocumentTitle('Admin Login');
  const {
    user,
    isAdmin,
    authReady,
    authBusy,
    authError,
    schemaMissing,
    signInWithEmail,
    signOut,
    clearAuthError,
  } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (authReady && user && isAdmin) {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [authReady, user, isAdmin, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Please enter a valid administrator email address.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    try {
      await signInWithEmail(trimmedEmail, password);
    } catch {
      // Handled via authError in AuthContext
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-[#040406] text-slate-100 flex flex-col justify-between hero-grid-bg">
      <header className="border-b border-white/8 bg-[#040406]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-sm font-bold text-white whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <img
              src={BRAND_ASSETS.logo}
              alt="AWS Student Builder Group logo"
              className="h-7 w-7 rounded-md object-cover border border-white/15"
              referrerPolicy="no-referrer"
            />
            <span>AWS Student Builder Group</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Event Site
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="glass-panel w-full max-w-md rounded-xl overflow-hidden shadow-2xl">
          <div className="border-b border-white/8 bg-[#161E27] px-6 py-5">
            <img
              src={BRAND_ASSETS.banner}
              alt="AWS Student Builder Group banner"
              className="h-14 w-full object-contain"
              referrerPolicy="no-referrer"
            />
          </div>

          <div className="p-7 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A855F7]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Restricted · {MAX_ADMIN_ACCOUNTS} Authorized Admin Accounts</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white">
                Admin Dashboard Sign In
              </h1>
              <p className="text-sm leading-relaxed text-slate-400">
                Sign in with one of the {MAX_ADMIN_ACCOUNTS} pre-approved administrator accounts to
                manage live rounds, team approvals, leaderboard rankings, winners, announcements,
                and private feedback.
              </p>
            </div>

            {displayedError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-200"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" aria-hidden="true" />
                <span>{displayedError}</span>
              </div>
            )}

            {user && !isAdmin && authReady ? (
              <div className="space-y-4 rounded-lg border border-rose-500/30 bg-rose-500/8 p-4 text-xs leading-relaxed text-slate-200">
                <p>
                  Signed in as <span className="font-mono text-white">{user.email}</span>. This
                  account is not on the server-side administrator allowlist or has not verified its
                  email address.
                </p>
                {schemaMissing ? (
                  <p className="text-purple-200">
                    The administrator database tables were not found in Supabase yet. Run{' '}
                    <span className="font-mono">supabase/migrations/003_live_event_upgrade.sql</span>{' '}
                    in your Supabase SQL Editor, then refresh.
                  </p>
                ) : (
                  <p className="text-slate-400">
                    Access is strictly limited to the {MAX_ADMIN_ACCOUNTS} pre-approved organizer
                    accounts verified by PostgreSQL Row Level Security.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void signOut()}
                  disabled={authBusy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/6 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/10 transition-colors"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out and try an authorized account
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="admin-email" className="block text-xs font-medium text-slate-300">
                    Administrator Email
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (localError) setLocalError(null);
                      }}
                      placeholder="admin@example.com"
                      className="w-full rounded-lg border border-white/12 bg-[#040406] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-password" className="block text-xs font-medium text-slate-300">
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-password"
                      type="password"
                      required
                      minLength={6}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (localError) setLocalError(null);
                      }}
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-white/12 bg-[#040406] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authBusy || !authReady}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#9333EA] px-5 py-3 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60 transition-colors"
                >
                  {authBusy ? 'Verifying credentials…' : 'Sign In to Admin Dashboard'}
                </button>
              </form>
            )}

            <p className="border-t border-white/8 pt-4 text-xs leading-relaxed text-slate-500">
              Public admin registration is disabled. Only {MAX_ADMIN_ACCOUNTS} pre-approved
              accounts verified against the server-side Supabase allowlist and PostgreSQL Row Level
              Security can access this portal.
            </p>
          </div>
        </div>
      </main>

      <footer className="border-t border-white/8 py-4 text-center text-xs text-slate-500">
        AWS Student Builder Group · Secure Organizer Portal
      </footer>
    </div>
  );
}
