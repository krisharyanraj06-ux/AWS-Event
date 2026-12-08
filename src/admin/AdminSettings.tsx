import { useEffect, useState, type FormEvent } from 'react';
import { Lock, LogOut, Save, ShieldCheck, Trash2 } from 'lucide-react';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  MAX_ADMIN_ACCOUNTS,
  type AdminAllowlistSlot,
} from '../types';
import {
  clearAdminAllowlistSlot,
  fetchAdminAllowlist,
  saveAdminAllowlistSlot,
  updateOwnProfile,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ConfirmModal } from '../components/ConfirmModal';
import { validateAdminSlotEmail } from '../utils/validation';

interface SlotDraft {
  email: string;
  displayName: string;
}

export function AdminSettings() {
  const { user, profile, adminSlot, refreshProfile, signOut, authBusy } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(profile?.displayName ?? user?.displayName ?? '');
  const [title, setTitle] = useState(profile?.title ?? 'Event Administrator');
  const [savingProfile, setSavingProfile] = useState(false);

  const [slots, setSlots] = useState<AdminAllowlistSlot[]>([
    {
      slot: 1,
      email: BOOTSTRAP_ADMIN_EMAIL,
      displayName: 'Primary Organizer',
      isActive: true,
      addedBy: 'bootstrap',
    },
    { slot: 2, email: null, displayName: '', isActive: false, addedBy: 'bootstrap' },
    { slot: 3, email: null, displayName: '', isActive: false, addedBy: 'bootstrap' },
  ]);
  const [allowlistTableReady, setAllowlistTableReady] = useState(true);
  const [drafts, setDrafts] = useState<Record<1 | 2 | 3, SlotDraft>>({
    1: { email: BOOTSTRAP_ADMIN_EMAIL, displayName: 'Primary Organizer' },
    2: { email: '', displayName: '' },
    3: { email: '', displayName: '' },
  });
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [clearingSlot, setClearingSlot] = useState<AdminAllowlistSlot | null>(null);

  const loadAllowlist = async () => {
    try {
      const result = await fetchAdminAllowlist();
      setAllowlistTableReady(result.tableReady);
      setSlots(result.slots);
      setDrafts({
        1: {
          email: result.slots[0]?.email ?? '',
          displayName: result.slots[0]?.displayName ?? '',
        },
        2: {
          email: result.slots[1]?.email ?? '',
          displayName: result.slots[1]?.displayName ?? '',
        },
        3: {
          email: result.slots[2]?.email ?? '',
          displayName: result.slots[2]?.displayName ?? '',
        },
      });
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Could not load admin allowlist.'), 'error');
    }
  };

  useEffect(() => {
    setDisplayName(profile?.displayName ?? user?.displayName ?? '');
    setTitle(profile?.title ?? 'Event Administrator');
    void loadAllowlist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const handleSaveSlot = async (slotNum: 1 | 2 | 3) => {
    const draft = drafts[slotNum];
    const validationErr = validateAdminSlotEmail(slotNum, draft.email);
    if (validationErr) {
      showToast(validationErr, 'error');
      return;
    }

    const normalized = draft.email.trim().toLowerCase();
    const duplicate = slots.find(
      (s) => s.slot !== slotNum && s.email && s.email.toLowerCase() === normalized
    );
    if (duplicate) {
      showToast(`That email is already assigned to Admin Slot ${duplicate.slot}.`, 'error');
      return;
    }

    setBusySlot(slotNum);
    try {
      await saveAdminAllowlistSlot(slotNum, normalized, draft.displayName.trim());
      showToast(`Admin Slot ${slotNum} updated to ${normalized}.`, 'success');
      await loadAllowlist();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, `Failed to update Admin Slot ${slotNum}.`), 'error');
    } finally {
      setBusySlot(null);
    }
  };

  const handleConfirmClearSlot = async () => {
    if (!clearingSlot || clearingSlot.slot === 1) return;
    setBusySlot(clearingSlot.slot);
    try {
      await clearAdminAllowlistSlot(clearingSlot.slot as 2 | 3, clearingSlot.email ?? '');
      showToast(`Cleared Admin Slot ${clearingSlot.slot}. Access revoked immediately.`, 'info');
      setClearingSlot(null);
      await loadAllowlist();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to clear admin slot.'), 'error');
    } finally {
      setBusySlot(null);
    }
  };

  const activeCount = slots.filter((s) => s.isActive && s.email).length;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-white">Admin Settings &amp; Strict Access Control</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Update your organizer profile and manage the fixed {MAX_ADMIN_ACCOUNTS}-account
          server-side administrator allowlist.
        </p>
      </div>

      {/* Profile Management */}
      <form
        onSubmit={(e) => void handleSaveProfile(e)}
        className="glass-panel rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Your Profile</h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              Signed in as <span className="font-mono text-zinc-200">{user?.email}</span>
              {adminSlot ? (
                <span className="ml-2 text-[#A855F7]">· Admin Slot {adminSlot} of {MAX_ADMIN_ACCOUNTS}</span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            disabled={authBusy}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-rose-500/40 hover:text-rose-300 transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="adm-name" className="block text-xs font-medium text-zinc-300">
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
            <label htmlFor="adm-title" className="block text-xs font-medium text-zinc-300">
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
          <span className="font-mono text-xs text-zinc-500 truncate max-w-xs">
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

      {/* Fixed 3-Slot Admin Allowlist */}
      <div className="glass-panel rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
            <h3>Server-Side Admin Allowlist (Fixed 3-Account Cap)</h3>
          </div>
          <span className="font-mono tabular-nums text-xs text-zinc-300">
            {activeCount} / {MAX_ADMIN_ACCOUNTS} active slots
          </span>
        </div>

        {!allowlistTableReady && (
          <div className="rounded-lg border border-purple-500/35 bg-purple-500/10 px-4 py-3 text-xs leading-relaxed text-purple-100">
            Run <span className="font-mono">supabase/migrations/003_live_event_upgrade.sql</span> in
            your Supabase SQL Editor to enable the PostgreSQL-enforced 3-slot{' '}
            <span className="font-mono">admin_allowlist</span> table and{' '}
            <span className="font-mono">verify_admin_access()</span> check.
          </div>
        )}

        <div className="space-y-3">
          {slots.map((slotRow) => {
            const sNum = slotRow.slot;
            const isPrimary = sNum === 1;
            const draft = drafts[sNum];
            const isSelf =
              Boolean(user?.email) &&
              Boolean(slotRow.email) &&
              user!.email.toLowerCase() === slotRow.email!.toLowerCase();
            const isBusy = busySlot === sNum;

            return (
              <div
                key={sNum}
                className="rounded-lg border border-white/[0.08] bg-[#040406] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#A855F7]">
                      SLOT {sNum} / {MAX_ADMIN_ACCOUNTS}
                    </span>
                    <span className="text-zinc-600" aria-hidden="true">·</span>
                    <span className={slotRow.isActive && slotRow.email ? 'text-emerald-400 font-medium' : 'text-zinc-500'}>
                      {slotRow.isActive && slotRow.email ? 'Active Admin' : 'Unassigned'}
                    </span>
                    {isPrimary && (
                      <>
                        <span className="text-zinc-600" aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-zinc-300">
                          <Lock className="h-3 w-3 text-[#38BDF8]" aria-hidden="true" />
                          Primary Owner
                        </span>
                      </>
                    )}
                    {isSelf && (
                      <>
                        <span className="text-zinc-600" aria-hidden="true">·</span>
                        <span className="text-[#38BDF8]">You</span>
                      </>
                    )}
                  </div>

                  {!isPrimary && slotRow.email && allowlistTableReady && (
                    <button
                      type="button"
                      disabled={isBusy || isSelf}
                      onClick={() => setClearingSlot(slotRow)}
                      title={isSelf ? 'You cannot revoke your own active session slot' : `Clear Admin Slot ${sNum}`}
                      className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Clear slot
                    </button>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-12 items-center">
                  <div className="sm:col-span-5">
                    <input
                      type="email"
                      value={draft.email}
                      disabled={isPrimary || !allowlistTableReady || isBusy}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [sNum]: { ...prev[sNum], email: e.target.value },
                        }))
                      }
                      placeholder={isPrimary ? BOOTSTRAP_ADMIN_EMAIL : `admin${sNum}@example.com`}
                      aria-label={`Admin slot ${sNum} email`}
                      className="w-full rounded-lg border border-white/12 bg-[#0a0a0e] px-3 py-2 text-xs font-mono text-white placeholder:text-zinc-600 focus:border-[#A855F7] focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      maxLength={100}
                      value={draft.displayName}
                      disabled={!allowlistTableReady || isBusy}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [sNum]: { ...prev[sNum], displayName: e.target.value },
                        }))
                      }
                      placeholder={`Organizer ${sNum} name`}
                      aria-label={`Admin slot ${sNum} display name`}
                      className="w-full rounded-lg border border-white/12 bg-[#0a0a0e] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#A855F7] focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <div className="sm:col-span-3 flex justify-end">
                    <button
                      type="button"
                      disabled={!allowlistTableReady || isBusy}
                      onClick={() => void handleSaveSlot(sNum)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#9333EA] hover:border-[#9333EA] disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      {isBusy ? 'Saving…' : 'Save Slot'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-xs leading-relaxed text-zinc-400 border-t border-white/[0.08] pt-4">
          Public registration is disabled. PostgreSQL enforces a hard 3-row primary key constraint
          (<span className="font-mono">slot in (1, 2, 3)</span>) so a 4th admin cannot be added.
          After saving Slots 2 or 3 here, create each account inside{' '}
          <span className="text-zinc-200">Supabase Dashboard → Authentication → Users</span> (with
          confirmed email) and keep public email signups turned off in Supabase Auth settings.
        </p>
      </div>

      <ConfirmModal
        open={Boolean(clearingSlot)}
        title={`Clear Admin Slot ${clearingSlot?.slot ?? ''}`}
        message={
          clearingSlot
            ? `Remove ${clearingSlot.email} from Admin Slot ${clearingSlot.slot}? They will immediately lose dashboard and database write access.`
            : ''
        }
        confirmLabel="Revoke Slot"
        busy={busySlot !== null}
        onConfirm={() => void handleConfirmClearSlot()}
        onCancel={() => setClearingSlot(null)}
      />
    </div>
  );
}
