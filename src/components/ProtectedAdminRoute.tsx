import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert, LogOut, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';

export function ProtectedAdminRoute({ children }: { children: ReactNode }) {
  const { user, isAdmin, authReady, authBusy, signOut } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#040406] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="mx-auto h-8 w-8 rounded-full border-2 border-[#A855F7] border-t-transparent animate-spin" />
          <p className="text-sm text-slate-400">Verifying administrator session…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#040406] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-white/10 bg-[#0a0a0e] p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-rose-500/12 text-rose-400">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold text-white">Administrator access required</h1>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
            Signed in as <span className="font-mono text-xs text-white">{user.email}</span>. This
            account is not on the server-side administrator allowlist or has an unconfirmed email.
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Dashboard access is strictly restricted to the 3 pre-approved event administrator
            accounts verified by Supabase Auth and PostgreSQL Row Level Security.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/"
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-white/12 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/6 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Public Site
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              disabled={authBusy}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#9333EA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
