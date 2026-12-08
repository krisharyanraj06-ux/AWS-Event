import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Inbox,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  SUGGESTION_CATEGORIES,
  type Suggestion,
  type SuggestionStatus,
} from '../types';
import {
  deleteSuggestionAdmin,
  updateSuggestionAdmin,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import { normalizeSuggestionStatus } from '../utils/validation';
import { buildSuggestionsCsv, downloadCsvFile } from '../utils/csv';
import { formatDisplayDate } from '../utils/countdown';
import { ConfirmModal } from '../components/ConfirmModal';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { useToast } from '../context/ToastContext';

interface SuggestionManagerProps {
  suggestions: Suggestion[];
  onChanged: () => Promise<void>;
}

type NormalizedStatus = 'pending' | 'reviewed' | 'implemented' | 'archived';

const STATUS_META: Record<NormalizedStatus, { label: string; colorClass: string }> = {
  pending: { label: 'Pending', colorClass: 'text-[#A855F7]' },
  reviewed: { label: 'Reviewed', colorClass: 'text-[#38BDF8]' },
  implemented: { label: 'Implemented', colorClass: 'text-emerald-400' },
  archived: { label: 'Archived', colorClass: 'text-slate-400' },
};

export function SuggestionManager({ suggestions, onChanged }: SuggestionManagerProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | NormalizedStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [inspecting, setInspecting] = useState<Suggestion | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<NormalizedStatus>('reviewed');

  const [deletingItem, setDeletingItem] = useState<Suggestion | null>(null);
  const [deleting, setDeleting] = useState(false);

  const counts = useMemo(() => {
    let pending = 0;
    let reviewed = 0;
    let implemented = 0;
    let archived = 0;
    for (const s of suggestions) {
      const norm = normalizeSuggestionStatus(s.status);
      if (norm === 'reviewed') reviewed += 1;
      else if (norm === 'implemented') implemented += 1;
      else if (norm === 'archived') archived += 1;
      else pending += 1;
    }
    return { all: suggestions.length, pending, reviewed, implemented, archived };
  }, [suggestions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suggestions.filter((item) => {
      const norm = normalizeSuggestionStatus(item.status);
      if (statusFilter !== 'all' && norm !== statusFilter) return false;
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.message.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.teamName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.adminNotes.toLowerCase().includes(q)
      );
    });
  }, [suggestions, search, statusFilter, categoryFilter]);

  const handleQuickStatus = async (item: Suggestion, nextStatus: SuggestionStatus) => {
    setBusyId(item.id);
    try {
      await updateSuggestionAdmin(item.id, nextStatus, item.adminNotes);
      const label = STATUS_META[normalizeSuggestionStatus(nextStatus)].label;
      showToast(`Suggestion marked as ${label}.`, 'success');
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to update suggestion.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openInspector = (item: Suggestion) => {
    setInspecting(item);
    setNotesDraft(item.adminNotes);
    const norm = normalizeSuggestionStatus(item.status);
    setStatusDraft(norm === 'pending' ? 'reviewed' : norm);
  };

  const handleSaveInspection = async () => {
    if (!inspecting) return;
    setBusyId(inspecting.id);
    try {
      await updateSuggestionAdmin(inspecting.id, statusDraft, notesDraft);
      showToast('Suggestion status and internal notes saved.', 'success');
      setInspecting(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to save notes.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deletingItem) return;
    setDeleting(true);
    try {
      await deleteSuggestionAdmin(deletingItem.id);
      showToast('Suggestion deleted permanently.', 'success');
      setDeletingItem(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to delete suggestion.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    if (filtered.length === 0) {
      showToast('No suggestions available to export.', 'info');
      return;
    }
    const csv = buildSuggestionsCsv(filtered);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`aws-sbg-suggestions-${stamp}.csv`, csv);
    showToast(`Exported ${filtered.length} suggestion(s) to CSV.`, 'success');
  };

  const filterTabs: Array<{ id: 'all' | NormalizedStatus; label: string }> = [
    { id: 'all', label: `All (${counts.all})` },
    { id: 'pending', label: `Pending (${counts.pending})` },
    { id: 'reviewed', label: `Reviewed (${counts.reviewed})` },
    { id: 'implemented', label: `Implemented (${counts.implemented})` },
    ...(counts.archived > 0 ? [{ id: 'archived' as const, label: `Archived (${counts.archived})` }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Suggestion Box Management</h2>
          <p className="mt-1 text-sm text-slate-400">
            Private participant submissions stored in Supabase. Track review status as Pending,
            Reviewed, or Implemented, add internal notes, or export to CSV.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/10 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Export CSV ({filtered.length})
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search message, name, or team…"
            aria-label="Search suggestions"
            className="w-full rounded-lg border border-white/12 bg-[#0a0a0e] pl-10 pr-8 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter suggestions by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-white/12 bg-[#0a0a0e] px-3 py-2 text-xs font-medium text-white focus:border-[#A855F7] focus:outline-none"
          >
            <option value="All">All Categories</option>
            {SUGGESTION_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Filter suggestions by status"
            className="inline-flex flex-wrap rounded-lg border border-white/10 bg-[#0a0a0e] p-1"
          >
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                aria-pressed={statusFilter === tab.id}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                  statusFilter === tab.id
                    ? 'bg-[#9333EA] text-white font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Inbox className="h-6 w-6 text-[#38BDF8]" aria-hidden="true" />}
          title={suggestions.length === 0 ? 'No suggestions received yet' : 'No matching suggestions'}
          description={
            suggestions.length === 0
              ? 'Submissions from the public Suggestion Box appear here privately for verified organizers only.'
              : 'Try adjusting your status, category, or search filter.'
          }
        />
      ) : (
        <div className="divide-y divide-white/8 rounded-xl border border-white/8 bg-[#0a0a0e]">
          {filtered.map((item) => {
            const busy = busyId === item.id;
            const norm = normalizeSuggestionStatus(item.status);
            const meta = STATUS_META[norm];

            return (
              <article key={item.id} className="p-5 sm:p-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-400">
                    <span className={`font-semibold ${meta.colorClass}`}>
                      {meta.label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-200">{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.name || 'Anonymous'}</span>
                    {item.teamName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-300">Team: {item.teamName}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <time
                      dateTime={item.createdAt ? item.createdAt.toISOString() : undefined}
                      className="font-mono tabular-nums text-slate-400"
                    >
                      {formatDisplayDate(item.createdAt, true)}
                    </time>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {norm !== 'pending' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(item, 'pending')}
                        aria-label={`Mark suggestion ${item.id} pending`}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-xs text-purple-300 hover:bg-purple-500/12 disabled:opacity-50"
                      >
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Pending
                      </button>
                    )}
                    {norm !== 'reviewed' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(item, 'reviewed')}
                        aria-label={`Mark suggestion ${item.id} reviewed`}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-xs text-[#38BDF8] hover:bg-sky-500/10 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Reviewed
                      </button>
                    )}
                    {norm !== 'implemented' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(item, 'implemented')}
                        aria-label={`Mark suggestion ${item.id} implemented`}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Implemented
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openInspector(item)}
                      className="rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/8"
                    >
                      Notes
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingItem(item)}
                      aria-label={`Delete suggestion ${item.id}`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-500/12 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-slate-100 whitespace-pre-wrap">
                  {item.message}
                </p>

                {item.adminNotes && (
                  <p className="text-xs text-slate-400 border-t border-white/6 pt-2">
                    <span className="font-semibold text-slate-300">Internal note:</span>{' '}
                    {item.adminNotes}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(inspecting)}
        onClose={() => setInspecting(null)}
        title="Review Suggestion"
        description={
          inspecting
            ? `${inspecting.category} · ${inspecting.name || 'Anonymous'} · ${formatDisplayDate(inspecting.createdAt, true)}`
            : undefined
        }
      >
        {inspecting && (
          <div className="space-y-4">
            <div className="rounded-lg border border-white/8 bg-[#040406] p-4 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
              {inspecting.message}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sug-admin-status" className="block text-xs font-medium text-slate-300">
                Status
              </label>
              <select
                id="sug-admin-status"
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value as NormalizedStatus)}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              >
                <option value="pending">Pending</option>
                <option value="reviewed">Reviewed</option>
                <option value="implemented">Implemented</option>
                {normalizeSuggestionStatus(inspecting.status) === 'archived' && (
                  <option value="archived">Archived (legacy)</option>
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sug-admin-notes" className="block text-xs font-medium text-slate-300">
                Internal Admin Notes (max 500 chars)
              </label>
              <textarea
                id="sug-admin-notes"
                rows={3}
                maxLength={500}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Record follow-up actions or owner assignments…"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-lg border border-white/12 px-4 py-2 text-sm text-slate-200 hover:bg-white/6"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === inspecting.id}
                onClick={() => void handleSaveInspection()}
                className="rounded-lg bg-[#9333EA] px-4 py-2 text-sm font-semibold text-white hover:bg-[#A855F7]"
              >
                Save Review
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingItem)}
        title="Delete suggestion"
        message="Permanently remove this participant suggestion? This action cannot be undone."
        confirmLabel="Delete Suggestion"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
}
