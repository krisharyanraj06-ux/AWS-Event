import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { EVENT_TRACKS, type Team } from '../types';
import {
  createTeamWithLeaderboard,
  deleteTeamCascade,
  updateTeamAndSyncLeaderboard,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import { SCHEMA_LIMITS, validateTeamInput, type ValidationErrors } from '../utils/validation';
import { Modal } from '../components/Modal';
import { ConfirmModal } from '../components/ConfirmModal';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';

interface TeamManagerProps {
  teams: Team[];
  onChanged: () => Promise<void>;
}

const EMPTY_FORM = {
  teamCode: '',
  name: '',
  track: EVENT_TRACKS[0] as string,
  leaderName: '',
  members: [''],
  projectTitle: '',
  description: '',
  logoUrl: '',
  featured: false,
  published: true,
};

export function TeamManager({ teams, onChanged }: TeamManagerProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [saving, setSaving] = useState(false);

  const [deletingTeam, setDeletingTeam] = useState<Team | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.teamCode.toLowerCase().includes(q) ||
        t.leaderName.toLowerCase().includes(q) ||
        t.track.toLowerCase().includes(q)
    );
  }, [teams, search]);

  const openCreate = () => {
    setEditingTeam(null);
    const nextNum = 101 + teams.length;
    setForm({ ...EMPTY_FORM, teamCode: `SBG-${nextNum}`, members: [''] });
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (team: Team) => {
    setEditingTeam(team);
    setForm({
      teamCode: team.teamCode,
      name: team.name,
      track: team.track,
      leaderName: team.leaderName,
      members: team.members.length > 0 ? [...team.members] : [team.leaderName],
      projectTitle: team.projectTitle,
      description: team.description,
      logoUrl: team.logoUrl,
      featured: team.featured,
      published: team.published,
    });
    setErrors({});
    setModalOpen(true);
  };

  const updateMember = (idx: number, value: string) => {
    setForm((prev) => {
      const next = [...prev.members];
      next[idx] = value;
      return { ...prev, members: next };
    });
  };

  const addMemberSlot = () => {
    if (form.members.length >= SCHEMA_LIMITS.teamMembersMax) return;
    setForm((prev) => ({ ...prev, members: [...prev.members, ''] }));
  };

  const removeMemberSlot = (idx: number) => {
    setForm((prev) => {
      const next = prev.members.filter((_, i) => i !== idx);
      return { ...prev, members: next.length > 0 ? next : [''] };
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const cleanMembers = form.members.map((m) => m.trim()).filter(Boolean);
    const validation = validateTeamInput({ ...form, members: cleanMembers });
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setSaving(true);
    try {
      if (editingTeam) {
        await updateTeamAndSyncLeaderboard(editingTeam.id, {
          ...form,
          members: cleanMembers,
        });
        showToast(`Updated team ${form.name}.`, 'success');
      } else {
        await createTeamWithLeaderboard({
          ...form,
          members: cleanMembers,
        });
        showToast(`Created team ${form.name} and initialized leaderboard entry.`, 'success');
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to save team.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingTeam) return;
    setDeleting(true);
    try {
      await deleteTeamCascade(deletingTeam.id, `${deletingTeam.teamCode} · ${deletingTeam.name}`);
      showToast(`Deleted team ${deletingTeam.name}.`, 'success');
      setDeletingTeam(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to delete team.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Team Management</h2>
          <p className="mt-1 text-sm text-slate-400">
            Add, edit, or delete participating teams. Changes synchronize automatically with the
            live leaderboard.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Team
        </button>
      </div>

      <div className="relative max-w-sm">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search teams by name, ID, or track…"
          aria-label="Search teams in admin"
          className="w-full rounded-lg border border-white/12 bg-[#0a0a0e] pl-10 pr-4 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6 text-[#38BDF8]" aria-hidden="true" />}
          title={teams.length === 0 ? 'No teams added yet' : 'No matching teams'}
          description={
            teams.length === 0
              ? 'Create your first participating team or load the sample event dataset from the Overview tab.'
              : 'Adjust your search query to locate a team.'
          }
          action={
            teams.length === 0 ? (
              <button
                type="button"
                onClick={openCreate}
                className="rounded-lg bg-[#9333EA] px-4 py-2 text-sm font-semibold text-white"
              >
                Create First Team
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-white/8 bg-[#0a0a0e]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left border-collapse">
              <thead>
                <tr className="border-b border-white/8 text-xs font-medium text-slate-400">
                  <th scope="col" className="py-3 pl-5 pr-3">ID</th>
                  <th scope="col" className="py-3 px-3">Team & Project</th>
                  <th scope="col" className="py-3 px-3">Track</th>
                  <th scope="col" className="py-3 px-3">Leader / Roster</th>
                  <th scope="col" className="py-3 px-3">Status</th>
                  <th scope="col" className="py-3 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 text-sm">
                {filtered.map((team) => (
                  <tr key={team.id} className="hover:bg-white/[0.025]">
                    <td className="py-3.5 pl-5 pr-3 font-mono text-xs text-slate-300 whitespace-nowrap">
                      {team.teamCode}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="font-semibold text-white">{team.name}</div>
                      {team.projectTitle && (
                        <div className="text-xs text-slate-400 truncate max-w-xs">
                          {team.projectTitle}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-xs text-slate-300 whitespace-nowrap">
                      {team.track}
                    </td>
                    <td className="py-3.5 px-3 text-xs">
                      <div className="text-slate-200">{team.leaderName}</div>
                      <div className="text-slate-400 tabular-nums">
                        {team.members.length} member{team.members.length === 1 ? '' : 's'}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-xs whitespace-nowrap">
                      <span className={team.published ? 'text-emerald-400' : 'text-slate-400'}>
                        {team.published ? 'Published' : 'Draft'}
                      </span>
                      {team.featured && (
                        <span className="text-[#A855F7]"> · Featured</span>
                      )}
                    </td>
                    <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(team)}
                          aria-label={`Edit team ${team.name}`}
                          className="rounded-lg p-2 text-slate-300 hover:bg-white/8 hover:text-white transition-colors"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingTeam(team)}
                          aria-label={`Delete team ${team.name}`}
                          className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/12 hover:text-rose-400 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Team Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingTeam ? `Edit ${editingTeam.name}` : 'Add Participating Team'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSave(e)} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="tm-code" className="block text-xs font-medium text-slate-300">
                Team ID *
              </label>
              <input
                id="tm-code"
                type="text"
                maxLength={24}
                value={form.teamCode}
                onChange={(e) => setForm({ ...form, teamCode: e.target.value })}
                placeholder="SBG-101"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm font-mono text-white focus:border-[#A855F7] focus:outline-none"
              />
              {errors.teamCode && <p className="text-xs text-rose-400">{errors.teamCode}</p>}
            </div>

            <div className="space-y-1">
              <label htmlFor="tm-track" className="block text-xs font-medium text-slate-300">
                Track *
              </label>
              <select
                id="tm-track"
                value={form.track}
                onChange={(e) => setForm({ ...form, track: e.target.value })}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              >
                {EVENT_TRACKS.map((tr) => (
                  <option key={tr} value={tr}>
                    {tr}
                  </option>
                ))}
              </select>
              {errors.track && <p className="text-xs text-rose-400">{errors.track}</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="tm-name" className="block text-xs font-medium text-slate-300">
                Team Name *
              </label>
              <input
                id="tm-name"
                type="text"
                maxLength={SCHEMA_LIMITS.teamNameMax}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Nimbus Pulse"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
              {errors.name && <p className="text-xs text-rose-400">{errors.name}</p>}
            </div>

            <div className="space-y-1">
              <label htmlFor="tm-leader" className="block text-xs font-medium text-slate-300">
                Team Leader *
              </label>
              <input
                id="tm-leader"
                type="text"
                maxLength={SCHEMA_LIMITS.teamLeaderMax}
                value={form.leaderName}
                onChange={(e) => setForm({ ...form, leaderName: e.target.value })}
                placeholder="Ananya Verma"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
              {errors.leaderName && <p className="text-xs text-rose-400">{errors.leaderName}</p>}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="tm-project" className="block text-xs font-medium text-slate-300">
              Project Title
            </label>
            <input
              id="tm-project"
              type="text"
              maxLength={SCHEMA_LIMITS.projectTitleMax}
              value={form.projectTitle}
              onChange={(e) => setForm({ ...form, projectTitle: e.target.value })}
              placeholder="Event-Driven Campus Emergency Dispatch"
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Team Members * (max {SCHEMA_LIMITS.teamMembersMax})
              </span>
              {form.members.length < SCHEMA_LIMITS.teamMembersMax && (
                <button
                  type="button"
                  onClick={addMemberSlot}
                  className="text-xs font-semibold text-[#A855F7] hover:text-[#C084FC]"
                >
                  + Add member
                </button>
              )}
            </div>
            <div className="space-y-2">
              {form.members.map((member, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.teamMemberNameMax}
                    value={member}
                    onChange={(e) => updateMember(idx, e.target.value)}
                    placeholder={`Member ${idx + 1} full name`}
                    aria-label={`Team member ${idx + 1}`}
                    className="flex-1 rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                  />
                  {form.members.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeMemberSlot(idx)}
                      aria-label={`Remove member ${idx + 1}`}
                      className="rounded-lg p-2 text-slate-400 hover:bg-white/8 hover:text-rose-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {errors.members && <p className="text-xs text-rose-400">{errors.members}</p>}
          </div>

          <div className="space-y-1">
            <label htmlFor="tm-desc" className="block text-xs font-medium text-slate-300">
              Team / Project Description
            </label>
            <textarea
              id="tm-desc"
              rows={3}
              maxLength={SCHEMA_LIMITS.teamDescriptionMax}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="tm-logo" className="block text-xs font-medium text-slate-300">
              Team Logo URL (optional, https:// or /assets/)
            </label>
            <input
              id="tm-logo"
              type="url"
              maxLength={SCHEMA_LIMITS.urlMax}
              value={form.logoUrl}
              onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
              placeholder="https://example.com/team-logo.png"
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
            {errors.logoUrl && <p className="text-xs text-rose-400">{errors.logoUrl}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => setForm({ ...form, published: e.target.checked })}
                className="h-4 w-4 accent-[#A855F7]"
              />
              Published publicly
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                className="h-4 w-4 accent-[#A855F7]"
              />
              Feature on homepage
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-white/8 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={saving}
              className="rounded-lg border border-white/12 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-white/6"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#9333EA] px-5 py-2 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60"
            >
              {saving ? 'Saving…' : editingTeam ? 'Save Changes' : 'Create Team'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deletingTeam)}
        title="Delete team"
        message={
          deletingTeam
            ? `Permanently delete "${deletingTeam.name}" (${deletingTeam.teamCode}) and its leaderboard score record? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Team"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeletingTeam(null)}
      />
    </div>
  );
}
