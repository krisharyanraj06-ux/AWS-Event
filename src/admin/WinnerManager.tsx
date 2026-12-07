import { useEffect, useState } from 'react';
import { Award, Eye, EyeOff, Save, Trash2 } from 'lucide-react';
import type { EventConfig, LeaderboardEntry, Team, Winner } from '../types';
import {
  deleteWinnerSlot,
  saveWinnerSlot,
  setAllWinnersPublishState,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import { toDateTimeLocalValue } from '../utils/countdown';
import { decodeRoundStatus } from '../utils/ranking';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';

interface WinnerManagerProps {
  eventConfig: EventConfig;
  teams: Team[];
  leaderboard: LeaderboardEntry[];
  winners: Winner[];
  onChanged: () => Promise<void>;
}

const SLOTS: Array<{ id: 'first' | 'second' | 'third'; position: 1 | 2 | 3; label: string }> = [
  { id: 'first', position: 1, label: 'First Position (1st Place)' },
  { id: 'second', position: 2, label: 'Second Position (2nd Place)' },
  { id: 'third', position: 3, label: 'Third Position (3rd Place)' },
];

interface SlotDraft {
  teamId: string;
  score: number;
  prize: string;
  description: string;
}

export function WinnerManager({
  eventConfig,
  teams,
  leaderboard,
  winners,
  onChanged,
}: WinnerManagerProps) {
  const { showToast } = useToast();
  const [announcedDate, setAnnouncedDate] = useState(
    toDateTimeLocalValue(eventConfig.winnerAnnouncementDate || new Date().toISOString())
  );
  const [drafts, setDrafts] = useState<Record<'first' | 'second' | 'third', SlotDraft>>({
    first: { teamId: '', score: 0, prize: '', description: '' },
    second: { teamId: '', score: 0, prize: '', description: '' },
    third: { teamId: '', score: 0, prize: '', description: '' },
  });
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [togglingPublish, setTogglingPublish] = useState(false);

  useEffect(() => {
    setAnnouncedDate(
      toDateTimeLocalValue(eventConfig.winnerAnnouncementDate || new Date().toISOString())
    );
    const next: Record<'first' | 'second' | 'third', SlotDraft> = {
      first: { teamId: '', score: 0, prize: '', description: '' },
      second: { teamId: '', score: 0, prize: '', description: '' },
      third: { teamId: '', score: 0, prize: '', description: '' },
    };
    for (const slot of SLOTS) {
      const found = winners.find((w) => w.position === slot.position || w.id === slot.id);
      if (found) {
        next[slot.id] = {
          teamId: found.teamId,
          score: found.score,
          prize: found.prize,
          description: found.description,
        };
      }
    }
    setDrafts(next);
  }, [winners, eventConfig.winnerAnnouncementDate]);

  const handleSelectTeam = (slotId: 'first' | 'second' | 'third', teamId: string) => {
    const entry = leaderboard.find((l) => l.teamId === teamId);
    const cleared = entry
      ? (decodeRoundStatus(entry.innovationScore) === 'qualified' ? 1 : 0) +
        (decodeRoundStatus(entry.architectureScore) === 'qualified' ? 1 : 0) +
        (decodeRoundStatus(entry.executionScore) === 'qualified' ? 1 : 0)
      : 3;
    setDrafts((prev) => ({
      ...prev,
      [slotId]: {
        ...prev[slotId],
        teamId,
        score: cleared,
      },
    }));
  };

  const handleSaveSlot = async (slot: (typeof SLOTS)[number]) => {
    const draft = drafts[slot.id];
    const team = teams.find((t) => t.id === draft.teamId);
    if (!team) {
      showToast('Select a participating team before saving this position.', 'error');
      return;
    }
    setBusySlot(slot.id);
    try {
      await saveWinnerSlot(slot.id, {
        position: slot.position,
        teamId: team.id,
        teamCode: team.teamCode,
        teamName: team.name,
        projectTitle: team.projectTitle,
        track: team.track,
        members: team.members,
        score: Number(draft.score) || 0,
        prize: draft.prize.trim(),
        description: draft.description.trim(),
        announcedDate: announcedDate ? new Date(announcedDate).toISOString() : new Date().toISOString(),
        published: eventConfig.winnersPublished,
      });
      showToast(`Saved ${team.name} in position #${slot.position}.`, 'success');
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to save winner.'), 'error');
    } finally {
      setBusySlot(null);
    }
  };

  const handleClearSlot = async (slotId: 'first' | 'second' | 'third') => {
    setBusySlot(slotId);
    try {
      await deleteWinnerSlot(slotId);
      setDrafts((prev) => ({
        ...prev,
        [slotId]: { teamId: '', score: 0, prize: '', description: '' },
      }));
      showToast('Cleared podium position.', 'info');
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to clear slot.'), 'error');
    } finally {
      setBusySlot(null);
    }
  };

  const handleTogglePublish = async () => {
    const nextState = !eventConfig.winnersPublished;
    if (nextState && winners.length === 0) {
      showToast('Save at least one winning team before publishing results.', 'error');
      return;
    }
    setTogglingPublish(true);
    try {
      await setAllWinnersPublishState(
        nextState,
        eventConfig,
        announcedDate ? new Date(announcedDate).toISOString() : new Date().toISOString()
      );
      showToast(
        nextState
          ? 'Winners are now LIVE on the public Winners page!'
          : 'Winner announcements hidden. Public sees "Winners will be announced soon."',
        'success'
      );
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to update publish state.'), 'error');
    } finally {
      setTogglingPublish(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#0a0a0e] p-6">
        <div>
          <h2 className="text-xl font-bold text-white">Winner Announcements</h2>
          <p className="mt-1 text-sm text-slate-400">
            Status:{' '}
            <span
              className={
                eventConfig.winnersPublished
                  ? 'font-semibold text-emerald-400'
                  : 'font-semibold text-purple-300'
              }
            >
              {eventConfig.winnersPublished ? 'Published publicly' : 'Hidden (pending state)'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="win-date" className="text-xs text-slate-400 whitespace-nowrap">
              Announcement Date
            </label>
            <input
              id="win-date"
              type="datetime-local"
              value={announcedDate}
              onChange={(e) => setAnnouncedDate(e.target.value)}
              className="rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-xs font-mono text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleTogglePublish()}
            disabled={togglingPublish}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
              eventConfig.winnersPublished
                ? 'border border-white/15 bg-white/8 text-white hover:bg-white/14'
                : 'bg-[#9333EA] text-white hover:bg-[#A855F7]'
            }`}
          >
            {eventConfig.winnersPublished ? (
              <>
                <EyeOff className="h-4 w-4" aria-hidden="true" />
                Unpublish Winners
              </>
            ) : (
              <>
                <Eye className="h-4 w-4" aria-hidden="true" />
                Publish Winners Live
              </>
            )}
          </button>
        </div>
      </div>

      {teams.length === 0 ? (
        <EmptyState
          icon={<Award className="h-6 w-6 text-[#A855F7]" aria-hidden="true" />}
          title="Add teams first"
          description="Create participating teams in the Teams tab so you can assign 1st, 2nd, and 3rd place winners."
        />
      ) : (
        <div className="grid gap-6">
          {SLOTS.map((slot) => {
            const draft = drafts[slot.id];
            const saved = winners.find((w) => w.position === slot.position || w.id === slot.id);
            const isBusy = busySlot === slot.id;

            return (
              <div
                key={slot.id}
                className="rounded-xl border border-white/8 bg-[#0a0a0e] p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-base font-semibold text-white">{slot.label}</h3>
                  {saved && (
                    <button
                      type="button"
                      onClick={() => void handleClearSlot(slot.id)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Clear slot
                    </button>
                  )}
                </div>

                <div className="grid gap-4 md:grid-cols-12">
                  <div className="md:col-span-5 space-y-1.5">
                    <label
                      htmlFor={`win-team-${slot.id}`}
                      className="block text-xs font-medium text-slate-300"
                    >
                      Winning Team
                    </label>
                    <select
                      id={`win-team-${slot.id}`}
                      value={draft.teamId}
                      onChange={(e) => handleSelectTeam(slot.id, e.target.value)}
                      className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                    >
                      <option value="">Select a team…</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.teamCode} — {t.name} ({t.track})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2 space-y-1.5">
                    <label
                      htmlFor={`win-score-${slot.id}`}
                      className="block text-xs font-medium text-zinc-300"
                    >
                      Rounds Cleared
                    </label>
                    <select
                      id={`win-score-${slot.id}`}
                      value={Math.min(3, Math.max(0, Math.round(draft.score > 3 ? 3 : draft.score)))}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [slot.id]: { ...prev[slot.id], score: Number(e.target.value) },
                        }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-[#A855F7] focus:outline-none"
                    >
                      <option value={3}>3 / 3</option>
                      <option value={2}>2 / 3</option>
                      <option value={1}>1 / 3</option>
                      <option value={0}>0 / 3</option>
                    </select>
                  </div>

                  <div className="md:col-span-5 space-y-1.5">
                    <label
                      htmlFor={`win-prize-${slot.id}`}
                      className="block text-xs font-medium text-slate-300"
                    >
                      Award / Prize Label
                    </label>
                    <input
                      id={`win-prize-${slot.id}`}
                      type="text"
                      maxLength={120}
                      value={draft.prize}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [slot.id]: { ...prev[slot.id], prize: e.target.value },
                        }))
                      }
                      placeholder="e.g., Champion Trophy · Cloud Credits"
                      className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={`win-desc-${slot.id}`}
                    className="block text-xs font-medium text-slate-300"
                  >
                    Judge Remarks / Winner Description
                  </label>
                  <textarea
                    id={`win-desc-${slot.id}`}
                    rows={2}
                    maxLength={1000}
                    value={draft.description}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [slot.id]: { ...prev[slot.id], description: e.target.value },
                      }))
                    }
                    placeholder="Highlight why this team stood out…"
                    className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleSaveSlot(slot)}
                    disabled={isBusy}
                    className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-[#9333EA] hover:text-white disabled:opacity-50 transition-colors"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    {isBusy ? 'Saving…' : `Save Position #${slot.position}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
