import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Clock,
  History,
  Lock,
  Pencil,
  PlayCircle,
  RotateCcw,
  Save,
  Sparkles,
  Unlock,
  XCircle,
} from 'lucide-react';
import type {
  CompetitionRound,
  LeaderboardEntry,
  RankedLeaderboardEntry,
  RankingAuditLog,
  RoundStatus,
  Team,
  TeamRoundProgress,
} from '../types';
import {
  clearAllManualOverridesAdmin,
  clearLeaderboardManualRankAdmin,
  setLeaderboardManualRankAdmin,
  upsertLeaderboardQualifier,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import {
  computeMoveRankOverride,
  computeQualifierSummary,
  decodeRoundStatus,
  formatRoundStatus,
  formatScore,
  QUALIFIER_ROUNDS,
  rankLeaderboard,
} from '../utils/ranking';
import { formatDisplayDate } from '../utils/countdown';
import { Modal } from '../components/Modal';
import { ConfirmModal } from '../components/ConfirmModal';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';

interface LeaderboardManagerProps {
  teams: Team[];
  entries: LeaderboardEntry[];
  rounds: CompetitionRound[];
  roundProgress: TeamRoundProgress[];
  rankingAuditLogs: RankingAuditLog[];
  onChanged: () => Promise<void>;
}

const NEXT_STATUS: Record<RoundStatus, RoundStatus> = {
  pending: 'in_progress',
  in_progress: 'qualified',
  qualified: 'finalist',
  finalist: 'eliminated',
  eliminated: 'pending',
};

function RoundToggleButton({
  status,
  disabled,
  label,
  onClick,
}: {
  status: RoundStatus;
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  const tone =
    status === 'finalist'
      ? 'border-[#A855F7]/50 bg-[#A855F7]/16 text-[#C084FC] hover:bg-[#A855F7]/25'
      : status === 'qualified'
        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20'
        : status === 'in_progress'
          ? 'border-sky-500/40 bg-sky-500/12 text-[#38BDF8] hover:bg-sky-500/20'
          : status === 'eliminated'
            ? 'border-rose-500/40 bg-rose-500/12 text-rose-300 hover:bg-rose-500/20'
            : 'border-white/12 bg-white/[0.03] text-zinc-400 hover:border-purple-400/40 hover:text-zinc-200';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      title="Click to cycle: Pending → In Progress → Qualified → Finalist → Eliminated"
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap ${tone}`}
    >
      {status === 'finalist' && <Sparkles className="h-3 w-3" aria-hidden="true" />}
      {status === 'qualified' && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
      {status === 'in_progress' && <PlayCircle className="h-3 w-3" aria-hidden="true" />}
      {status === 'eliminated' && <XCircle className="h-3 w-3" aria-hidden="true" />}
      {status === 'pending' && <Clock className="h-3 w-3" aria-hidden="true" />}
      <span>{status === 'eliminated' ? 'Out' : formatRoundStatus(status)}</span>
    </button>
  );
}

export function LeaderboardManager({
  teams,
  entries,
  rounds,
  roundProgress,
  rankingAuditLogs,
  onChanged,
}: LeaderboardManagerProps) {
  const { showToast } = useToast();
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [round1, setRound1] = useState<RoundStatus>('pending');
  const [round2, setRound2] = useState<RoundStatus>('pending');
  const [round3, setRound3] = useState<RoundStatus>('pending');
  const [numericScoreDraft, setNumericScoreDraft] = useState('0');
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [quickBusyKey, setQuickBusyKey] = useState<string | null>(null);

  // Manual Rank Override modal
  const [pinTarget, setPinTarget] = useState<RankedLeaderboardEntry | null>(null);
  const [pinRankInput, setPinRankInput] = useState('1');
  const [pinReason, setPinReason] = useState('');
  const [resetAllOpen, setResetAllOpen] = useState(false);

  const entryByTeamId = useMemo(
    () => new Map(entries.map((e) => [e.teamId, e])),
    [entries]
  );

  const mergedRanked = useMemo(() => {
    const approved = teams.filter((t) => (t.approvalStatus ?? 'approved') === 'approved');
    const combined: LeaderboardEntry[] = approved.map((team) => {
      const existing = entryByTeamId.get(team.id);
      if (existing) return existing;
      return {
        id: team.id,
        teamId: team.id,
        teamCode: team.teamCode,
        teamName: team.name,
        track: team.track,
        members: team.members,
        innovationScore: 0,
        architectureScore: 0,
        executionScore: 0,
        bonusPoints: 0,
        totalScore: 0,
        numericScore: 0,
        manualRank: null,
        manualOverride: false,
        lastDelta: 0,
        trend: 'steady',
        published: team.published,
      };
    });
    return rankLeaderboard(combined, { rounds, roundProgress });
  }, [teams, entryByTeamId, rounds, roundProgress]);

  const activeOverrideCount = useMemo(
    () => mergedRanked.filter((r) => r.isManualOverride).length,
    [mergedRanked]
  );

  const openEditor = (teamId: string) => {
    const team = teams.find((t) => t.id === teamId);
    if (!team) return;
    const existing = entryByTeamId.get(teamId);
    setEditingTeam(team);
    setRound1(decodeRoundStatus(existing?.innovationScore ?? 0));
    setRound2(decodeRoundStatus(existing?.architectureScore ?? 0));
    setRound3(decodeRoundStatus(existing?.executionScore ?? 0));
    setNumericScoreDraft(String(existing?.numericScore ?? 0));
    setPublished(existing?.published ?? team.published);
  };

  const handleSaveQualifiers = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTeam) return;
    const parsedScore = Number(numericScoreDraft);
    if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 10000) {
      showToast('Score must be a number between 0 and 10,000.', 'error');
      return;
    }

    setSaving(true);
    try {
      const prev = entryByTeamId.get(editingTeam.id)?.totalScore ?? 0;
      await upsertLeaderboardQualifier(
        editingTeam,
        { round1, round2, round3, numericScore: parsedScore, published },
        prev
      );
      showToast(
        `Updated scores & qualifiers for ${editingTeam.name}. Active manual rank overrides preserved.`,
        'success'
      );
      setEditingTeam(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to update qualifier status.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickCycle = async (teamId: string, roundKey: 'round1' | 'round2' | 'round3') => {
    const team = teams.find((t) => t.id === teamId);
    if (!team) return;
    const existing = entryByTeamId.get(teamId);
    const current = {
      round1: decodeRoundStatus(existing?.innovationScore ?? 0),
      round2: decodeRoundStatus(existing?.architectureScore ?? 0),
      round3: decodeRoundStatus(existing?.executionScore ?? 0),
    };
    const nextState = NEXT_STATUS[current[roundKey]];
    const updated = { ...current, [roundKey]: nextState };

    if (roundKey === 'round3' && (nextState === 'qualified' || nextState === 'finalist')) {
      updated.round1 = 'qualified';
      updated.round2 = 'qualified';
    } else if (roundKey === 'round2' && (nextState === 'qualified' || nextState === 'finalist')) {
      updated.round1 = 'qualified';
    }

    setQuickBusyKey(`${teamId}:${roundKey}`);
    try {
      await upsertLeaderboardQualifier(
        team,
        { ...updated, published: existing?.published ?? team.published },
        existing?.totalScore ?? 0
      );
      const roundMeta = QUALIFIER_ROUNDS.find((r) => r.key === roundKey);
      showToast(
        `${team.name} · ${roundMeta?.label ?? roundKey} marked ${formatRoundStatus(nextState)}.`,
        'success'
      );
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Quick round update failed.'), 'error');
    } finally {
      setQuickBusyKey(null);
    }
  };

  const handleMove = async (teamId: string, direction: 'up' | 'down') => {
    const plan = computeMoveRankOverride(mergedRanked, teamId, direction);
    if (!plan) return;
    const row = mergedRanked.find((r) => r.teamId === teamId);
    setQuickBusyKey(`move:${teamId}`);
    try {
      await setLeaderboardManualRankAdmin({
        teamId: plan.targetTeamId,
        teamName: plan.targetTeamName,
        previousRank: plan.previousRank,
        newRank: plan.newRank,
        changeType: direction === 'up' ? 'move_up' : 'move_down',
        reason: `Moved ${direction} by administrator`,
        published: row?.published ?? true,
        ...(plan.displacedTeamId && plan.displacedNewRank
          ? {
              displaced: {
                teamId: plan.displacedTeamId,
                teamName: plan.displacedTeamName ?? 'Team',
                previousRank: plan.newRank,
                newRank: plan.displacedNewRank,
              },
            }
          : {}),
      });
      showToast(
        `Moved ${plan.targetTeamName} from #${plan.previousRank} to #${plan.newRank} (pinned).`,
        'success'
      );
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Could not move team rank.'), 'error');
    } finally {
      setQuickBusyKey(null);
    }
  };

  const openPinModal = (row: RankedLeaderboardEntry) => {
    setPinTarget(row);
    setPinRankInput(String(row.manualRank ?? row.rank));
    setPinReason(row.overrideReason ?? '');
  };

  const handleSavePin = async (e: FormEvent) => {
    e.preventDefault();
    if (!pinTarget) return;
    const targetRank = Math.round(Number(pinRankInput));
    if (!Number.isInteger(targetRank) || targetRank < 1 || targetRank > mergedRanked.length) {
      showToast(`Enter a rank between 1 and ${mergedRanked.length}.`, 'error');
      return;
    }

    setSaving(true);
    try {
      await setLeaderboardManualRankAdmin({
        teamId: pinTarget.teamId,
        teamName: pinTarget.teamName,
        previousRank: pinTarget.rank,
        newRank: targetRank,
        changeType: 'manual_override',
        reason: pinReason.trim() || 'Manual judge ranking override',
        published: pinTarget.published,
      });
      showToast(`Pinned ${pinTarget.teamName} to position #${targetRank}.`, 'success');
      setPinTarget(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to set manual rank override.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClearPin = async (row: RankedLeaderboardEntry) => {
    setQuickBusyKey(`unpin:${row.teamId}`);
    try {
      await clearLeaderboardManualRankAdmin(row.teamId, row.teamName, row.rank);
      showToast(`${row.teamName} returned to automatic scoring order.`, 'info');
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Could not clear rank override.'), 'error');
    } finally {
      setQuickBusyKey(null);
    }
  };

  const handleResetAllOverrides = async () => {
    setSaving(true);
    try {
      await clearAllManualOverridesAdmin(activeOverrideCount);
      showToast('All manual ranking overrides cleared. Standings are now automatic.', 'info');
      setResetAllOpen(false);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to reset overrides.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const previewSummary = computeQualifierSummary({ round1, round2, round3 });

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Leaderboard &amp; Ranking Overrides</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Automatic rankings sort by rounds cleared, stage progression, and judge score. Move
            any team up/down or pin an exact position — manual overrides persist and are never
            overwritten by automatic score recalculations.
          </p>
        </div>
        {activeOverrideCount > 0 && (
          <button
            type="button"
            onClick={() => setResetAllOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/35 bg-purple-500/10 px-3.5 py-2 text-xs font-semibold text-purple-200 hover:bg-purple-500/20 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Overrides ({activeOverrideCount})
          </button>
        )}
      </div>

      {mergedRanked.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6 text-[#A855F7]" aria-hidden="true" />}
          title="No approved teams available"
          description="Add or approve teams in the Teams tab first, then return here to manage live scores, qualifier statuses, and manual ranking overrides."
        />
      ) : (
        <div className="glass-panel overflow-hidden rounded-xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-zinc-400">
                  <th scope="col" className="py-3 pl-5 pr-3 w-28">Rank / Move</th>
                  <th scope="col" className="py-3 px-3">Team</th>
                  <th scope="col" className="py-3 px-3">R1 · Prompt-post</th>
                  <th scope="col" className="py-3 px-3">R2 · Hack-the-logo</th>
                  <th scope="col" className="py-3 px-3">R3 · Web Command</th>
                  <th scope="col" className="py-3 px-3 text-right">Score</th>
                  <th scope="col" className="py-3 px-3 text-right">Cleared</th>
                  <th scope="col" className="py-3 pl-3 pr-5 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {mergedRanked.map((row, idx) => {
                  const moving = quickBusyKey === `move:${row.teamId}`;
                  const unpinning = quickBusyKey === `unpin:${row.teamId}`;
                  return (
                    <tr
                      key={row.teamId}
                      className={`hover:bg-purple-500/[0.04] ${
                        row.isManualOverride ? 'bg-purple-500/[0.03]' : ''
                      }`}
                    >
                      <td className="py-3.5 pl-5 pr-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="flex flex-col">
                            <button
                              type="button"
                              disabled={idx === 0 || moving}
                              onClick={() => void handleMove(row.teamId, 'up')}
                              aria-label={`Move ${row.teamName} up`}
                              title="Move up one position (manual override)"
                              className="rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-25"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === mergedRanked.length - 1 || moving}
                              onClick={() => void handleMove(row.teamId, 'down')}
                              aria-label={`Move ${row.teamName} down`}
                              title="Move down one position (manual override)"
                              className="rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-25"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div>
                            <div
                              className={`font-mono tabular-nums font-bold ${
                                row.isManualOverride
                                  ? 'text-[#A855F7]'
                                  : row.liveStatus === 'finalist'
                                    ? 'text-[#C084FC]'
                                    : row.roundsCleared >= 1
                                      ? 'text-[#38BDF8]'
                                      : 'text-zinc-400'
                              }`}
                            >
                              #{row.rank}
                            </div>
                            {row.isManualOverride && (
                              <div className="text-[10px] font-mono text-[#A855F7]">
                                Pinned · Auto #{row.autoRank}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-semibold text-white">{row.teamName}</div>
                        <div className="text-xs text-zinc-400">
                          <span className="font-mono">{row.teamCode}</span> · {row.track}
                          {!row.published && <span className="text-purple-300"> · Hidden</span>}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <RoundToggleButton
                          status={row.round1}
                          disabled={quickBusyKey === `${row.teamId}:round1`}
                          label={`Cycle Round 1 status for ${row.teamName}`}
                          onClick={() => void handleQuickCycle(row.teamId, 'round1')}
                        />
                      </td>
                      <td className="py-3.5 px-3">
                        <RoundToggleButton
                          status={row.round2}
                          disabled={quickBusyKey === `${row.teamId}:round2`}
                          label={`Cycle Round 2 status for ${row.teamName}`}
                          onClick={() => void handleQuickCycle(row.teamId, 'round2')}
                        />
                      </td>
                      <td className="py-3.5 px-3">
                        <RoundToggleButton
                          status={row.round3}
                          disabled={quickBusyKey === `${row.teamId}:round3`}
                          label={`Cycle Round 3 status for ${row.teamName}`}
                          onClick={() => void handleQuickCycle(row.teamId, 'round3')}
                        />
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-white whitespace-nowrap">
                        {formatScore(row.effectiveScore)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs text-zinc-300 whitespace-nowrap">
                        {row.shortStatus}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPinModal(row)}
                            title={
                              row.isManualOverride
                                ? 'Edit pinned rank override'
                                : 'Set manual rank override'
                            }
                            aria-label={`Set manual rank for ${row.teamName}`}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                              row.isManualOverride
                                ? 'border-[#A855F7]/50 bg-[#A855F7]/15 text-[#C084FC] hover:bg-[#A855F7]/25'
                                : 'border-white/10 text-zinc-300 hover:bg-white/8 hover:text-white'
                            }`}
                          >
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Pin
                          </button>
                          {row.isManualOverride && (
                            <button
                              type="button"
                              disabled={unpinning}
                              onClick={() => void handleClearPin(row)}
                              title="Clear override and return to automatic ranking"
                              aria-label={`Clear manual rank override for ${row.teamName}`}
                              className="rounded-md border border-white/10 p-1.5 text-zinc-400 hover:bg-rose-500/12 hover:text-rose-300 disabled:opacity-40"
                            >
                              <Unlock className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditor(row.teamId)}
                            className="inline-flex items-center gap-1 rounded-md bg-white/8 px-2.5 py-1 text-xs font-medium text-white hover:bg-[#9333EA] transition-colors"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ranking Change Audit Log */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <History className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
            <h3>Ranking Change Audit Log</h3>
          </div>
          <span className="font-mono tabular-nums text-xs text-zinc-500">
            {rankingAuditLogs.length} record{rankingAuditLogs.length === 1 ? '' : 's'}
          </span>
        </div>
        {rankingAuditLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-400">
            Manual ranking overrides, move up/down changes, and override resets will be logged here
            with admin email, previous rank, new rank, and timestamp.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-zinc-400">
                  <th scope="col" className="py-2.5 pl-5 pr-3">Team</th>
                  <th scope="col" className="py-2.5 px-3">Change</th>
                  <th scope="col" className="py-2.5 px-3">Reason</th>
                  <th scope="col" className="py-2.5 px-3">Admin</th>
                  <th scope="col" className="py-2.5 pl-3 pr-5 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {rankingAuditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pl-5 pr-3 font-medium text-white">{log.teamName}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      {log.changeType === 'clear_override' ? (
                        <span className="text-zinc-300">#{log.previousRank} → Auto</span>
                      ) : log.changeType === 'clear_all' ? (
                        <span className="text-zinc-300">Reset {log.previousRank} pin(s)</span>
                      ) : (
                        <span className="text-[#C084FC]">
                          #{log.previousRank} → #{log.newRank}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-zinc-400 max-w-xs truncate">
                      {log.reason || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-zinc-400 truncate max-w-[180px]">
                      {log.actorEmail || 'admin'}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                      {formatDisplayDate(log.createdAt, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Score & Qualifier Status Modal */}
      <Modal
        open={Boolean(editingTeam)}
        onClose={() => !saving && setEditingTeam(null)}
        title={editingTeam ? `Edit Score & Rounds · ${editingTeam.name}` : 'Edit Team Standing'}
        description={editingTeam ? `${editingTeam.teamCode} · ${editingTeam.track}` : undefined}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveQualifiers(e)} className="space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="lb-num-score" className="block text-xs font-medium text-zinc-300">
              Judge Total Score (0 – 10,000, used for automatic tie-breaking &amp; display)
            </label>
            <input
              id="lb-num-score"
              type="number"
              min={0}
              max={10000}
              step={0.5}
              value={numericScoreDraft}
              onChange={(e) => setNumericScoreDraft(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm font-mono tabular-nums text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="space-y-3">
            {(
              [
                { meta: QUALIFIER_ROUNDS[0], value: round1, setter: setRound1 },
                { meta: QUALIFIER_ROUNDS[1], value: round2, setter: setRound2 },
                { meta: QUALIFIER_ROUNDS[2], value: round3, setter: setRound3 },
              ] as const
            ).map(({ meta, value, setter }) => (
              <div
                key={meta.key}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#040406] p-3.5"
              >
                <div>
                  <div className="text-xs text-zinc-400">
                    {meta.day} · {meta.label}
                  </div>
                  <div className="text-sm font-semibold text-white">{meta.name}</div>
                </div>
                <select
                  aria-label={`${meta.label} status`}
                  value={value}
                  onChange={(e) => setter(e.target.value as RoundStatus)}
                  className="rounded-lg border border-white/12 bg-[#0a0a0e] px-3 py-1.5 text-xs font-medium text-white focus:border-[#A855F7] focus:outline-none"
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="qualified">Qualified</option>
                  <option value="finalist">Finalist</option>
                  <option value="eliminated">Eliminated</option>
                </select>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#040406] px-4 py-3">
            <div>
              <div className="text-xs font-medium text-zinc-400">Resulting Progression</div>
              <div className="text-xs text-zinc-300 mt-0.5">{previewSummary.stageLabel}</div>
            </div>
            <span className="font-mono tabular-nums text-lg font-bold text-[#A855F7]">
              {previewSummary.shortStatus}
            </span>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
              className="h-4 w-4 accent-[#A855F7]"
            />
            Visible on public leaderboard
          </label>

          <div className="flex items-center justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={() => setEditingTeam(null)}
              disabled={saving}
              className="rounded-lg border border-white/12 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-white/6"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-5 py-2 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Updating…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Manual Rank Override Pin Modal */}
      <Modal
        open={Boolean(pinTarget)}
        onClose={() => !saving && setPinTarget(null)}
        title={pinTarget ? `Pin Manual Rank · ${pinTarget.teamName}` : 'Manual Rank Override'}
        description={
          pinTarget
            ? `Current position: #${pinTarget.rank} · Automatic score rank: #${pinTarget.autoRank}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleSavePin(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="pin-rank-num" className="block text-xs font-medium text-zinc-300">
              Target Position (1 – {mergedRanked.length}) *
            </label>
            <input
              id="pin-rank-num"
              type="number"
              min={1}
              max={Math.max(1, mergedRanked.length)}
              required
              value={pinRankInput}
              onChange={(e) => setPinRankInput(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm font-mono text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pin-rank-reason" className="block text-xs font-medium text-zinc-300">
              Reason (recorded in ranking audit log)
            </label>
            <input
              id="pin-rank-reason"
              type="text"
              maxLength={240}
              value={pinReason}
              onChange={(e) => setPinReason(e.target.value)}
              placeholder="e.g., Judges live demo tie-breaker"
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <p className="text-xs text-zinc-400">
            This team will stay locked at the selected slot even when other teams&apos; scores or
            round qualifications change automatically.
          </p>

          <div className="flex justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={() => setPinTarget(null)}
              disabled={saving}
              className="rounded-lg border border-white/12 px-4 py-2 text-sm text-zinc-200 hover:bg-white/6"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9333EA] px-5 py-2 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Saving…' : 'Pin Rank'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={resetAllOpen}
        title="Reset all manual ranking overrides"
        message={`Clear ${activeOverrideCount} active manual override(s) and revert the entire public leaderboard to automatic scoring order? This action will be recorded in the ranking audit log.`}
        confirmLabel="Reset All Overrides"
        busy={saving}
        onConfirm={() => void handleResetAllOverrides()}
        onCancel={() => setResetAllOpen(false)}
      />
    </div>
  );
}
