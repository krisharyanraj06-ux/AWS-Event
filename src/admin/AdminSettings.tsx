import { useEffect, useState, type FormEvent } from 'react';
import { LogOut, Save, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { BOOTSTRAP_ADMIN_EMAIL, type AdminGrant, type UserProfile } from '../types';
import {
  fetchAdminGrants,
  fetchAllProfilesAdmin,
  grantAdminAccess,
  revokeAdminAccess,
  updateOwnProfile,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ConfirmModal } from '../components/ConfirmModal';
import { SCHEMA_LIMITS } from '../utils/validation';

export function AdminSettings() {
  const { user, profile, refreshProfile, signOut, authBusy } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(profile?.displayName ?? user?.displayName ?? '');
  const [title, setTitle] = useState(profile?.title ?? 'Event Administrator');
  const [savingProfile, setSavingProfile] = useState(false);

  const [grants, setGrants] = useState<AdminGrant[]>([]);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [newUid, setNewUid] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [granting, setGranting] = useState(false);
  const [revokingGrant, setRevokingGrant] = useState<AdminGrant | null>(null);
  const [revoking, setRevoking] = useState(false);

  const loadAccessLists = async () => {
    try {
      const [g, p] = await Promise.all([fetchAdminGrants(), fetchAllProfilesAdmin()]);
      setGrants(g);
      setProfiles(p);
    } catch (err) {
      console.warn('Could not fetch admin grant lists:', err);
    }
  };

  useEffect(() => {
    setDisplayName(profile?.displayName ?? user?.displayName ?? '');
    setTitle(profile?.title ?? 'Event Administrator');
    void loadAccessLists();
  }, [profile, user]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    try {
      await updateOwnProfile(user.uid, { displayName, title });
      await refreshProfile();
      showToast('Admin profile updated.', 'success');
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to update profile.'), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleGrantAdmin = async (e: FormEvent) => {
    e.preventDefault();
    const uid = newUid.trim();
    const email = newEmail.trim();
    if (uid && !SCHEMA_LIMITS.idPattern.test(uid)) {
      showToast('Enter a valid Supabase User UUID (or leave blank to match by email).', 'error');
      return;
    }
    if (!uid && !email.includes('@')) {
      showToast('Enter the co-organizer email address or Supabase User ID.', 'error');
      return;
    }
    setGranting(true);
    try {
      await grantAdminAccess({ uid, email, displayName: newName.trim() || email.split('@')[0] });
      showToast(`Granted admin privileges to ${email}.`, 'success');
      setNewUid('');
      setNewEmail('');
      setNewName('');
      await loadAccessLists();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to grant admin access.'), 'error');
    } finally {
      setGranting(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokingGrant) return;
    setRevoking(true);
    try {
      await revokeAdminAccess(revokingGrant.uid, revokingGrant.email);
      showToast(`Revoked admin access for ${revokingGrant.email}.`, 'info');
      setRevokingGrant(null);
      await loadAccessLists();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to revoke access.'), 'error');
    } finally {
      setRevoking(false);
    }
  };

  const candidateUsers = profiles.filter(
    (p) =>
      p.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase() &&
      !grants.some((g) => g.uid === p.uid)
  );

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-white">Admin Settings & Access Control</h2>
        <p className="mt-1 text-sm text-slate-400">
          Update your organizer profile and manage authorized administrator accounts.
        </p>
      </div>

      {/* Profile Management */}
      <form
        onSubmit={(e) => void handleSaveProfile(e)}
        className="rounded-xl border border-white/8 bg-[#0a0a0e] p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/8 pb-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Your Profile</h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Signed in as <span className="font-mono text-slate-200">{user?.email}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            disabled={authBusy}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-rose-500/40 hover:text-rose-300 transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="adm-name" className="block text-xs font-medium text-slate-300">
              Display Name
            </label>
            <input
              id="adm-name"
              type="text"
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="adm-title" className="block text-xs font-medium text-slate-300">
              Organizer Role Title
            </label>
            <input
              id="adm-title"
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Lead Student Organizer"
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="font-mono text-xs text-slate-500 truncate max-w-xs">
            UID: {user?.uid}
          </span>
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-4 py-2 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {savingProfile ? 'Saving…' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Authorized Administrators */}
      <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-6 space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
          <h3>Authorized Administrators</h3>
        </div>

        <div className="divide-y divide-white/8 rounded-lg border border-white/8 bg-[#040406]">
          <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
            <div className="min-w-0">
              <div className="font-medium text-white truncate">{BOOTSTRAP_ADMIN_EMAIL}</div>
              <div className="text-xs text-slate-400">Primary Owner · Always authorized</div>
            </div>
            <span className="text-xs font-medium text-[#A855F7] whitespace-nowrap">Owner</span>
          </div>

          {grants.map((g) => (
            <div key={g.uid} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
              <div className="min-w-0">
                <div className="font-medium text-white truncate">
                  {g.displayName || g.email}{' '}
                  <span className="text-xs font-mono text-slate-400">({g.email})</span>
                </div>
                <div className="text-xs text-slate-500 font-mono truncate">
                  UID: {g.uid} · Granted by {g.grantedBy}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRevokingGrant(g)}
                aria-label={`Revoke admin access for ${g.email}`}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/12 hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Quick grant from signed-in participant profiles */}
        {candidateUsers.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-300">
              Users who signed in without admin access
            </p>
            <div className="space-y-2">
              {candidateUsers.map((cand) => (
                <div
                  key={cand.uid}
                  className="flex items-center justify-between gap-3 rounded-lg border border-white/8 bg-[#040406] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="text-white font-medium">{cand.displayName}</span>{' '}
                    <span className="text-slate-400 font-mono">({cand.email})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewUid(cand.uid);
                      setNewEmail(cand.email);
                      setNewName(cand.displayName);
                    }}
                    className="font-semibold text-[#38BDF8] hover:text-sky-300 whitespace-nowrap"
                  >
                    Fill form
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleGrantAdmin(e)} className="space-y-3 border-t border-white/8 pt-5">
          <h4 className="text-xs font-semibold text-slate-200">Grant Co-Organizer Access</h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={newUid}
              onChange={(e) => setNewUid(e.target.value)}
              placeholder="Supabase User ID (optional if email given)"
              aria-label="New admin Supabase UID"
              className="rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-xs font-mono text-white focus:border-[#A855F7] focus:outline-none"
            />
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="organizer@example.com"
              aria-label="New admin email"
              className="rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-xs text-white focus:border-[#A855F7] focus:outline-none"
            />
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Full name (optional)"
              aria-label="New admin name"
              className="rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-xs text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={granting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/6 px-4 py-2 text-xs font-semibold text-white hover:bg-[#9333EA] hover:text-white transition-colors"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              {granting ? 'Granting…' : 'Grant Admin Access'}
            </button>
          </div>
        </form>
      </div>

      <ConfirmModal
        open={Boolean(revokingGrant)}
        title="Revoke admin access"
        message={
          revokingGrant
            ? `Remove administrator permissions for ${revokingGrant.email}? They will immediately lose access to the Admin Dashboard.`
            : ''
        }
        confirmLabel="Revoke Access"
        busy={revoking}
        onConfirm={() => void handleRevoke()}
        onCancel={() => setRevokingGrant(null)}
      />
    </div>
  );
}
