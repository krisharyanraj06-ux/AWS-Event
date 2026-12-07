import { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  MessageSquareText,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { EventFeedback, FeedbackStatus } from '../types';
import { deleteFeedbackAdmin, updateFeedbackAdmin } from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import { buildFeedbackCsv, downloadCsvFile } from '../utils/csv';
import { computeFeedbackStats, getRatingLabel } from '../utils/feedback';
import { formatDisplayDate } from '../utils/countdown';
import { ConfirmModal } from '../components/ConfirmModal';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { useToast } from '../context/ToastContext';

interface FeedbackManagerProps {
  feedback: EventFeedback[];
  onChanged: () => Promise<void>;
}

const STATUS_STYLE: Record<FeedbackStatus, string> = {
  new: 'text-[#A855F7]',
  reviewed: 'text-emerald-400',
  archived: 'text-slate-400',
};

function InlineStars({ rating, label }: { rating: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
      <span className="text-zinc-500">{label}</span>
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={`h-3 w-3 ${
              star <= rating ? 'fill-[#A855F7] text-[#C084FC]' : 'fill-transparent text-zinc-700'
            }`}
          />
        ))}
      </span>
      <span className="font-mono tabular-nums font-semibold text-white">{rating}/5</span>
    </span>
  );
}

export function FeedbackManager({ feedback, onChanged }: FeedbackManagerProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all');
  const [ratingFilter, setRatingFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [inspecting, setInspecting] = useState<EventFeedback | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<FeedbackStatus>('reviewed');

  const [deletingItem, setDeletingItem] = useState<EventFeedback | null>(null);
  const [deleting, setDeleting] = useState(false);

  const stats = useMemo(() => computeFeedbackStats(feedback), [feedback]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feedback.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (ratingFilter !== 'all' && item.overallRating !== Number(ratingFilter)) return false;
      if (!q) return true;
      return (
        item.likedMost.toLowerCase().includes(q) ||
        item.shouldImprove.toLowerCase().includes(q) ||
        item.additionalSuggestions.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.teamName.toLowerCase().includes(q) ||
        item.adminNotes.toLowerCase().includes(q)
      );
    });
  }, [feedback, search, statusFilter, ratingFilter]);

  const handleQuickStatus = async (item: EventFeedback, nextStatus: FeedbackStatus) => {
    setBusyId(item.id);
    try {
      await updateFeedbackAdmin(item.id, item.source, nextStatus, item.adminNotes);
      showToast(`Feedback marked as ${nextStatus}.`, 'success');
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to update feedback status.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openInspector = (item: EventFeedback) => {
    setInspecting(item);
    setNotesDraft(item.adminNotes);
    setStatusDraft(item.status === 'new' ? 'reviewed' : item.status);
  };

  const handleSaveInspection = async () => {
    if (!inspecting) return;
    setBusyId(inspecting.id);
    try {
      await updateFeedbackAdmin(inspecting.id, inspecting.source, statusDraft, notesDraft);
      showToast('Feedback review notes saved.', 'success');
      setInspecting(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to save review notes.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deletingItem) return;
    setDeleting(true);
    try {
      await deleteFeedbackAdmin(deletingItem.id, deletingItem.source);
      showToast('Feedback response deleted permanently.', 'success');
      setDeletingItem(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to delete feedback.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    if (filtered.length === 0) {
      showToast('No feedback responses available to export.', 'info');
      return;
    }
    const csv = buildFeedbackCsv(filtered);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`aws-sbg-feedback-${stamp}.csv`, csv);
    showToast(`Exported ${filtered.length} feedback response(s) to CSV.`, 'success');
  };

  const formatAvg = (value: number | null) => (value === null ? '—' : `${value.toFixed(1)} / 5`);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Event Feedback</h2>
          <p className="mt-1 text-sm text-slate-400">
            Private star ratings and reflections submitted by participants. Only verified
            administrators can access these responses.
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

      {/* 4-Column Quantitative Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-5">
          <div className="text-xs text-slate-400">Total Responses</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-white">
            {stats.total}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {stats.newCount} new · {stats.anonymousCount} anonymous
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-5">
          <div className="text-xs text-slate-400">Avg. Overall Experience</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-[#C084FC]">
            {formatAvg(stats.avgOverall)}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {stats.total > 0 ? `${stats.distribution[5]} five-star ratings` : 'No ratings yet'}
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-5">
          <div className="text-xs text-slate-400">Avg. Organization</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-white">
            {formatAvg(stats.avgOrganization)}
          </div>
          <div className="mt-1 text-xs text-slate-400">Schedule, venue &amp; pacing</div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-5">
          <div className="text-xs text-slate-400">Avg. Learning Experience</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-white">
            {formatAvg(stats.avgLearning)}
          </div>
          <div className="mt-1 text-xs text-slate-400">Mentoring &amp; takeaways</div>
        </div>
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
            placeholder="Search comments, name, or team…"
            aria-label="Search feedback responses"
            className="w-full rounded-lg border border-white/12 bg-[#0a0a0e] pl-10 pr-8 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear feedback search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter feedback by overall rating"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            className="rounded-lg border border-white/12 bg-[#0a0a0e] px-3 py-2 text-xs font-medium text-white focus:border-[#A855F7] focus:outline-none"
          >
            <option value="all">All Ratings</option>
            {[5, 4, 3, 2, 1].map((r) => (
              <option key={r} value={String(r)}>
                {r} Stars — {getRatingLabel(r)} ({stats.distribution[r as 1 | 2 | 3 | 4 | 5]})
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Filter feedback by status"
            className="inline-flex rounded-lg border border-white/10 bg-[#0a0a0e] p-1"
          >
            {(
              [
                { id: 'all', label: `All (${stats.total})` },
                { id: 'new', label: `New (${stats.newCount})` },
                { id: 'reviewed', label: `Reviewed (${stats.reviewedCount})` },
                { id: 'archived', label: `Archived (${stats.archivedCount})` },
              ] as const
            ).map((tab) => (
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

      {/* Feedback List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<MessageSquareText className="h-6 w-6 text-[#A855F7]" aria-hidden="true" />}
          title={feedback.length === 0 ? 'No feedback submitted yet' : 'No matching feedback'}
          description={
            feedback.length === 0
              ? 'Structured ratings and comments submitted through the public Event Feedback form will appear here privately.'
              : 'Try adjusting your rating, status, or search filter.'
          }
        />
      ) : (
        <div className="divide-y divide-white/8 rounded-xl border border-white/8 bg-[#0a0a0e]">
          {filtered.map((item) => {
            const busy = busyId === item.id;
            const isAnon = item.isAnonymous || (!item.name.trim() && !item.teamName.trim());
            return (
              <article key={item.id} className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-400">
                    <span className={`font-semibold capitalize ${STATUS_STYLE[item.status]}`}>
                      {item.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-200">
                      {isAnon ? 'Anonymous participant' : item.name || 'Participant'}
                    </span>
                    {!isAnon && item.teamName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-300">Team: {item.teamName}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {formatDisplayDate(item.createdAt, true)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.status !== 'reviewed' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(item, 'reviewed')}
                        aria-label={`Mark feedback ${item.id} reviewed`}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Reviewed
                      </button>
                    )}
                    {item.status !== 'archived' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(item, 'archived')}
                        aria-label={`Archive feedback ${item.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/8 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        Archive
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openInspector(item)}
                      className="rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/8 whitespace-nowrap"
                    >
                      Notes
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingItem(item)}
                      aria-label={`Delete feedback ${item.id}`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-500/12 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Unboxed 3-metric rating strip */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-white/[0.06] py-2.5">
                  <InlineStars rating={item.overallRating} label="Overall" />
                  <InlineStars rating={item.organizationRating} label="Organization" />
                  <InlineStars rating={item.learningRating} label="Learning" />
                </div>

                {/* Structured answers */}
                <div className="grid gap-4 md:grid-cols-2 text-sm">
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-emerald-400/90">Liked most</div>
                    <p className="leading-relaxed text-slate-100 whitespace-pre-wrap">
                      {item.likedMost}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-purple-300">Should improve</div>
                    <p className="leading-relaxed text-slate-200 whitespace-pre-wrap">
                      {item.shouldImprove}
                    </p>
                  </div>
                </div>

                {item.additionalSuggestions && (
                  <div className="space-y-1 text-sm pt-1">
                    <div className="text-xs font-medium text-slate-400">Additional suggestions</div>
                    <p className="leading-relaxed text-slate-300 whitespace-pre-wrap">
                      {item.additionalSuggestions}
                    </p>
                  </div>
                )}

                {item.adminNotes && (
                  <p className="text-xs text-slate-400 border-t border-white/6 pt-2.5">
                    <span className="font-semibold text-slate-300">Internal note:</span>{' '}
                    {item.adminNotes}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Review & Notes Modal */}
      <Modal
        open={Boolean(inspecting)}
        onClose={() => setInspecting(null)}
        title="Review Feedback"
        description={
          inspecting
            ? `${inspecting.overallRating}/5 Overall · ${
                inspecting.isAnonymous || (!inspecting.name.trim() && !inspecting.teamName.trim())
                  ? 'Anonymous'
                  : inspecting.name
              }`
            : undefined
        }
      >
        {inspecting && (
          <div className="space-y-4">
            <div className="rounded-lg border border-white/8 bg-[#040406] p-4 space-y-3 text-sm">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-300 tabular-nums border-b border-white/[0.06] pb-2.5">
                <span>Overall: {inspecting.overallRating}/5</span>
                <span>Organization: {inspecting.organizationRating}/5</span>
                <span>Learning: {inspecting.learningRating}/5</span>
              </div>
              <div>
                <div className="text-xs font-medium text-emerald-400/90 mb-1">Liked most</div>
                <p className="text-slate-200 whitespace-pre-wrap">{inspecting.likedMost}</p>
              </div>
              <div>
                <div className="text-xs font-medium text-purple-300 mb-1">Should improve</div>
                <p className="text-slate-200 whitespace-pre-wrap">{inspecting.shouldImprove}</p>
              </div>
              {inspecting.additionalSuggestions && (
                <div>
                  <div className="text-xs font-medium text-slate-400 mb-1">
                    Additional suggestions
                  </div>
                  <p className="text-slate-300 whitespace-pre-wrap">
                    {inspecting.additionalSuggestions}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="fb-admin-status" className="block text-xs font-medium text-slate-300">
                Status
              </label>
              <select
                id="fb-admin-status"
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value as FeedbackStatus)}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              >
                <option value="new">New</option>
                <option value="reviewed">Reviewed</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="fb-admin-notes" className="block text-xs font-medium text-slate-300">
                Internal Admin Notes (max 500 chars)
              </label>
              <textarea
                id="fb-admin-notes"
                rows={3}
                maxLength={500}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Record action items or follow-ups for future events…"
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
        title="Delete feedback response"
        message="Permanently remove this participant feedback submission? This action cannot be undone."
        confirmLabel="Delete Feedback"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
}
