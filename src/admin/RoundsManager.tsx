import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Flag,
  History,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  CompetitionRound,
  CompetitionRoundState,
  LeaderboardEntry,
  RoundStatus,
  Team,
  TeamRoundHistoryEntry,
  TeamRoundProgress,
} from '../types';
import {
  advanceTeamToNextRoundAdmin,
  createCompetitionRoundAdmin,
  deleteCompetitionRoundAdmin,
  fetchTeamRoundHistoryAdmin,
  updateCompetitionRoundAdmin,
  updateTeamRoundProgressAdmin,
  upsertLeaderboardQualifier,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import {
  decodeRoundStatus,
  formatRoundStatus,
  formatScore,
} from '../utils/ranking';
import { formatDisplayDate } from '../utils/countdown';
import { Modal } from '../components/Modal';
import { ConfirmModal } from '../components/ConfirmModal';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';

interface RoundsManagerProps {
  teams: Team[];
  entries: LeaderboardEntry[];
  rounds: CompetitionRound[];
  roundProgress: TeamRoundProgress[];
  roundsTableReady: boolean;
  onChanged: () => Promise<void>;
}

const ROUND_STATE_TEXT: Record<CompetitionRoundState, { label: string; cls: string }> = {
  upcoming: { label: 'Upcoming', cls: 'text-zinc-400' },
  active: { label: 'Live Now', cls: 'text-[#A855F7]' },
  completed: { label: 'Completed', cls: 'text-emerald-400' },
};

const STATUS_SELECT_OPTIONS: Array<{ value: RoundStatus; label: string }> = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'finalist', label: 'Finalist' },
  { value: 'eliminated', label: 'Eliminated' },
];

function statusTextClass(status: RoundStatus): string {
  switch (status) {
    case 'finalist':
      return 'text-[#A855F7]';
    case 'qualified':
      return 'text-emerald-400';
    case 'in_progress':
      return 'text-[#38BDF8]';
    case 'eliminated':
      return 'text-rose-400';
    default:
      return 'text-zinc-400';
  }
}

export function RoundsManager({
  teams,
  entries,
  rounds,
  roundProgress,
  roundsTableReady,
  onChanged,
}: RoundsManagerProps) {
  const { showToast } = useToast();
  const orderedRounds = useMemo(
    () => [...rounds].sort((a, b) => a.roundNumber - b.roundNumber),
    [rounds]
  );

  const [selectedRoundId, setSelectedRoundId] = useState<string>(
    () => orderedRounds.find((r) => r.status === 'active')?.id ?? orderedRounds[0]?.id ?? ''
  );
  const [search, setSearch] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, string>>({});

  // Round CRUD Modal
  const [roundModalOpen, setRoundModalOpen] = useState(false);
  const [editingRound, setEditingRound] = useState<CompetitionRound | null>(null);
  const [roundForm, setRoundForm] = useState({
    roundNumber: 4,
    name: '',
    dayLabel: 'Day 2',
    description: '',
    status: 'upcoming' as CompetitionRoundState,
    isFinale: false,
  });
  const [savingRound, setSavingRound] = useState(false);
  const [deletingRound, setDeletingRound] = useState<CompetitionRound | null>(null);

  // Team History Modal
  const [historyTeam, setHistoryTeam] = useState<Team | null>(null);
  const [historyRows, setHistoryRows] = useState<TeamRoundHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const activeRound = useMemo(() => {
    return (
      orderedRounds.find((r) => r.id === selectedRoundId) ??
      orderedRounds.find((r) => r.status === 'active') ??
      orderedRounds[0] ??
      null
    );
  }, [orderedRounds, selectedRoundId]);

  const nextRound = useMemo(() => {
    if (!activeRound) return null;
    return orderedRounds.find((r) => r.roundNumber > activeRound.roundNumber) ?? null;
  }, [orderedRounds, activeRound]);

  const entryByTeamId = useMemo(
    () => new Map(entries.map((e) => [e.teamId, e])),
    [entries]
  );

  const progressMap = useMemo(() => {
    const map = new Map<string, TeamRoundProgress>();
    for (const p of roundProgress) {
      map.set(`${p.teamId}:${p.roundId}`, p);
    }
    return map;
  }, [roundProgress]);

  const approvedTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teams
      .filter((t) => (t.approvalStatus ?? 'approved') === 'approved')
      .filter((t) => {
        if (!q) return true;
        return (
          t.name.toLowerCase().includes(q) ||
          t.teamCode.toLowerCase().includes(q) ||
          t.track.toLowerCase().includes(q)
        );
      });
  }, [teams, search]);

  const getTeamRoundStatus = (teamId: string, round: CompetitionRound): RoundStatus => {
    const explicit = progressMap.get(`${teamId}:${round.id}`);
    if (explicit) return explicit.status;
    const lb = entryByTeamId.get(teamId);
    if (!lb) return 'pending';
    if (round.roundNumber === 1) return decodeRoundStatus(lb.innovationScore);
    if (round.roundNumber === 2) return decodeRoundStatus(lb.architectureScore);
    if (round.roundNumber === 3) return decodeRoundStatus(lb.executionScore);
    return 'pending';
  };

  const getTeamRoundScore = (teamId: string, round: CompetitionRound): number => {
    return progressMap.get(`${teamId}:${round.id}`)?.score ?? 0;
  };

  const openCreateRound = () => {
    const nextNum =
      orderedRounds.length > 0
        ? Math.max(...orderedRounds.map((r) => r.roundNumber)) + 1
        : 1;
    setEditingRound(null);
    setRoundForm({
      roundNumber: nextNum,
      name: '',
      dayLabel: nextNum >= 3 ? 'Day 2' : 'Day 1',
      description: '',
      status: 'upcoming',
      isFinale: false,
    });
    setRoundModalOpen(true);
  };

  const openEditRound = (round: CompetitionRound) => {
    setEditingRound(round);
    setRoundForm({
      roundNumber: round.roundNumber,
      name: round.name,
      dayLabel: round.dayLabel,
      description: round.description,
      status: round.status,
      isFinale: round.isFinale,
    });
    setRoundModalOpen(true);
  };

  const handleSaveRound = async (e: FormEvent) => {
    e.preventDefault();
    if (roundForm.name.trim().length < 2) {
      showToast('Round name must be at least 2 characters.', 'error');
      return;
    }
    setSavingRound(true);
    try {
      if (editingRound) {
        await updateCompetitionRoundAdmin(editingRound.id, roundForm);
        showToast(`Updated Round ${roundForm.roundNumber} (${roundForm.name}).`, 'success');
      } else {
        const newId = await createCompetitionRoundAdmin(roundForm);
        setSelectedRoundId(newId);
        showToast(`Created Round ${roundForm.roundNumber} (${roundForm.name}).`, 'success');
      }
      setRoundModalOpen(false);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to save round.'), 'error');
    } finally {
      setSavingRound(false);
    }
  };

  const handleDeleteRound = async () => {
    if (!deletingRound) return;
    setSavingRound(true);
    try {
      await deleteCompetitionRoundAdmin(
        deletingRound.id,
        `Round ${deletingRound.roundNumber} · ${deletingRound.name}`
      );
      showToast(`Deleted Round ${deletingRound.roundNumber}.`, 'info');
      setDeletingRound(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to delete round.'), 'error');
    } finally {
      setSavingRound(false);
    }
  };

  const handleStatusChange = async (team: Team, newStatus: RoundStatus) => {
    if (!activeRound) return;
    setBusyKey(`st:${team.id}`);
    try {
      const key = `${team.id}:${activeRound.id}`;
      const scoreVal =
        scoreDrafts[key] !== undefined
          ? Number(scoreDrafts[key])
          : getTeamRoundScore(team.id, activeRound);

      if (roundsTableReady) {
        await updateTeamRoundProgressAdmin({
          team,
          round: activeRound,
          allRounds: orderedRounds,
          existingProgress: roundProgress,
          newStatus,
          newScore: Number.isFinite(scoreVal) ? scoreVal : 0,
        });
      } else {
        // Fallback for legacy 3-round leaderboard columns before 003 migration runs
        const lb = entryByTeamId.get(team.id);
        const r1 = activeRound.roundNumber === 1 ? newStatus : decodeRoundStatus(lb?.innovationScore ?? 0);
        const r2 = activeRound.roundNumber === 2 ? newStatus : decodeRoundStatus(lb?.architectureScore ?? 0);
        const r3 = activeRound.roundNumber === 3 ? newStatus : decodeRoundStatus(lb?.executionScore ?? 0);
        await upsertLeaderboardQualifier(team, { round1: r1, round2: r2, round3: r3 });
      }
      showToast(
        `${team.name} · Round ${activeRound.roundNumber} set to ${formatRoundStatus(newStatus)}.`,
        'success'
      );
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to update round status.'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveScore = async (team: Team) => {
    if (!activeRound) return;
    const key = `${team.id}:${activeRound.id}`;
    const parsed = Number(scoreDrafts[key] ?? getTeamRoundScore(team.id, activeRound));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000) {
      showToast('Round score must be between 0 and 1000.', 'error');
      return;
    }
    setBusyKey(`sc:${team.id}`);
    try {
      await updateTeamRoundProgressAdmin({
        team,
        round: activeRound,
        allRounds: orderedRounds,
        existingProgress: roundProgress,
        newStatus: getTeamRoundStatus(team.id, activeRound),
        newScore: parsed,
        note: `Updated Round ${activeRound.roundNumber} score to ${parsed}`,
      });
      showToast(`Saved Round ${activeRound.roundNumber} score (${parsed}) for ${team.name}.`, 'success');
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to save round score.'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAdvanceTeam = async (team: Team) => {
    if (!activeRound) return;
    setBusyKey(`adv:${team.id}`);
    try {
      if (roundsTableReady) {
        await advanceTeamToNextRoundAdmin({
          team,
          fromRound: activeRound,
          nextRound,
          allRounds: orderedRounds,
          existingProgress: roundProgress,
        });
      } else {
        const lb = entryByTeamId.get(team.id);
        const r1 = decodeRoundStatus(lb?.innovationScore ?? 0);
        const r2 = decodeRoundStatus(lb?.architectureScore ?? 0);
        const r3 = decodeRoundStatus(lb?.executionScore ?? 0);
        if (activeRound.roundNumber === 1) {
          await upsertLeaderboardQualifier(team, { round1: 'qualified', round2: 'in_progress', round3: r3 });
        } else if (activeRound.roundNumber === 2) {
          await upsertLeaderboardQualifier(team, { round1: 'qualified', round2: 'qualified', round3: 'finalist' });
        } else {
          await upsertLeaderboardQualifier(team, { round1: 'qualified', round2: 'qualified', round3: 'finalist' });
        }
      }

      showToast(
        nextRound
          ? `${team.name} qualified and advanced to Round ${nextRound.roundNumber} (${nextRound.name})!`
          : `${team.name} marked as Grand Finale Finalist!`,
        'success'
      );
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to advance team.'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const openTeamHistory = async (team: Team) => {
    setHistoryTeam(team);
    setLoadingHistory(true);
    try {
      const rows = await fetchTeamRoundHistoryAdmin(team.id, 40);
      setHistoryRows(rows);
    } catch {
      setHistoryRows([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Live Round Management</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Configure competition rounds, advance teams in real time, set round statuses (In
            Progress, Qualified, Finalist, Eliminated), and inspect immutable history.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateRound}
          disabled={!roundsTableReady}
          title={
            roundsTableReady
              ? 'Add another competition round'
              : 'Run migration 003_live_event_upgrade.sql to create custom rounds'
          }
          className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Round
        </button>
      </div>

      {/* Competition Rounds Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {orderedRounds.map((round) => {
          const isSelected = activeRound?.id === round.id;
          const stateMeta = ROUND_STATE_TEXT[round.status];
          const qualifiedInRound = approvedTeams.filter((t) => {
            const st = getTeamRoundStatus(t.id, round);
            return st === 'qualified' || st === 'finalist';
          }).length;
          const inProgressInRound = approvedTeams.filter(
            (t) => getTeamRoundStatus(t.id, round) === 'in_progress'
          ).length;

          return (
            <div
              key={round.id}
              onClick={() => setSelectedRoundId(round.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedRoundId(round.id);
                }
              }}
              className={`glass-card rounded-xl p-5 text-left cursor-pointer transition-all ${
                isSelected ? '!border-[#A855F7]/75 bg-purple-500/[0.06]' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs">
                  <span className="font-mono text-zinc-500">
                    R{round.roundNumber} · {round.dayLabel}
                  </span>
                  <div className={`mt-0.5 font-semibold ${stateMeta.cls}`}>
                    {stateMeta.label}
                    {round.isFinale ? ' · Finale' : ''}
                  </div>
                </div>
                {roundsTableReady && (
                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => openEditRound(round)}
                      aria-label={`Edit Round ${round.roundNumber}`}
                      className="rounded-md p-1.5 text-zinc-400 hover:bg-white/8 hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {orderedRounds.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setDeletingRound(round)}
                        aria-label={`Delete Round ${round.roundNumber}`}
                        className="rounded-md p-1.5 text-zinc-400 hover:bg-rose-500/12 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <h3 className="mt-2.5 text-base font-bold text-white">{round.name}</h3>
              {round.description && (
                <p className="mt-1 text-xs text-zinc-400 line-clamp-2">{round.description}</p>
              )}

              <div className="mt-4 flex items-center justify-between border-t border-white/[0.08] pt-3 text-xs font-mono tabular-nums">
                <span className="text-emerald-400">{qualifiedInRound} cleared</span>
                <span className="text-[#38BDF8]">{inProgressInRound} active</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Round Team Advancement Table */}
      {activeRound && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Round {activeRound.roundNumber}: {activeRound.name} — Team Progression
              </h3>
              <p className="text-xs text-zinc-400">
                Updates broadcast immediately to the public leaderboard and team directory via
                Supabase Realtime. Active manual ranking overrides are preserved.
              </p>
            </div>
            <div className="relative w-full sm:w-64 shrink-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter approved teams…"
                aria-label="Filter teams in selected round"
                className="w-full rounded-lg border border-white/12 bg-[#0a0a0e] pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#A855F7] focus:outline-none"
              />
            </div>
          </div>

          {approvedTeams.length === 0 ? (
            <EmptyState
              icon={<Flag className="h-6 w-6 text-[#A855F7]" aria-hidden="true" />}
              title="No approved teams yet"
              description="Approve registered teams or create a new team in the Teams tab to start advancing them across rounds."
            />
          ) : (
            <div className="glass-panel overflow-hidden rounded-xl">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs font-medium text-zinc-400">
                      <th scope="col" className="py-3 pl-5 pr-3">Team</th>
                      <th scope="col" className="py-3 px-3">Current Stage</th>
                      <th scope="col" className="py-3 px-3">
                        R{activeRound.roundNumber} Status
                      </th>
                      {roundsTableReady && (
                        <th scope="col" className="py-3 px-3">
                          R{activeRound.roundNumber} Score
                        </th>
                      )}
                      <th scope="col" className="py-3 pl-3 pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-sm">
                    {approvedTeams.map((team) => {
                      const status = getTeamRoundStatus(team.id, activeRound);
                      const score = getTeamRoundScore(team.id, activeRound);
                      const draftKey = `${team.id}:${activeRound.id}`;
                      const draftVal = scoreDrafts[draftKey] ?? String(score);
                      const isRowBusy =
                        busyKey === `st:${team.id}` ||
                        busyKey === `sc:${team.id}` ||
                        busyKey === `adv:${team.id}`;

                      return (
                        <tr key={team.id} className="hover:bg-purple-500/[0.04]">
                          <td className="py-3.5 pl-5 pr-3">
                            <div className="font-semibold text-white">{team.name}</div>
                            <div className="text-xs text-zinc-400">
                              <span className="font-mono">{team.teamCode}</span> · {team.track}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-xs whitespace-nowrap">
                            <span className="font-mono text-zinc-200">
                              R{team.currentRound ?? 1}
                            </span>
                            <span className="text-zinc-600 mx-1.5">·</span>
                            <span className={statusTextClass((team.competitionStatus ?? 'in_progress') as RoundStatus)}>
                              {formatRoundStatus((team.competitionStatus ?? 'in_progress') as RoundStatus)}
                            </span>
                          </td>
                          <td className="py-3.5 px-3">
                            <select
                              aria-label={`Round ${activeRound.roundNumber} status for ${team.name}`}
                              value={status}
                              disabled={isRowBusy}
                              onChange={(e) =>
                                void handleStatusChange(team, e.target.value as RoundStatus)
                              }
                              className={`rounded-lg border border-white/12 bg-[#040406] px-2.5 py-1.5 text-xs font-medium focus:border-[#A855F7] focus:outline-none disabled:opacity-50 ${statusTextClass(status)}`}
                            >
                              {STATUS_SELECT_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value} className="text-white">
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          {roundsTableReady && (
                            <td className="py-3.5 px-3">
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  max={1000}
                                  step={0.5}
                                  value={draftVal}
                                  disabled={isRowBusy}
                                  aria-label={`Round ${activeRound.roundNumber} score for ${team.name}`}
                                  onChange={(e) =>
                                    setScoreDrafts((prev) => ({
                                      ...prev,
                                      [draftKey]: e.target.value,
                                    }))
                                  }
                                  className="w-20 rounded-md border border-white/12 bg-[#040406] px-2 py-1 text-xs font-mono tabular-nums text-white focus:border-[#A855F7] focus:outline-none"
                                />
                                {Number(draftVal) !== score && (
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => void handleSaveScore(team)}
                                    aria-label={`Save score for ${team.name}`}
                                    className="rounded-md bg-[#9333EA] p-1.5 text-white hover:bg-[#A855F7] disabled:opacity-50"
                                  >
                                    <Save className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                          <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isRowBusy || status === 'eliminated'}
                                onClick={() => void handleAdvanceTeam(team)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#A855F7]/40 bg-[#A855F7]/12 px-2.5 py-1.5 text-xs font-semibold text-[#C084FC] hover:bg-[#9333EA] hover:text-white disabled:opacity-35 transition-colors"
                              >
                                {nextRound ? `Advance to R${nextRound.roundNumber}` : 'Mark Finalist'}
                                <ArrowRight className="h-3 w-3" aria-hidden="true" />
                              </button>
                              {roundsTableReady && (
                                <button
                                  type="button"
                                  onClick={() => void openTeamHistory(team)}
                                  aria-label={`View round history for ${team.name}`}
                                  title="View competition history"
                                  className="rounded-md border border-white/10 p-1.5 text-zinc-400 hover:bg-white/8 hover:text-white transition-colors"
                                >
                                  <History className="h-3.5 w-3.5" />
                                </button>
                              )}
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
        </div>
      )}

      {/* Create / Edit Round Modal */}
      <Modal
        open={roundModalOpen}
        onClose={() => !savingRound && setRoundModalOpen(false)}
        title={editingRound ? `Edit Round ${editingRound.roundNumber}` : 'Add Competition Round'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveRound(e)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="rnd-num" className="block text-xs font-medium text-zinc-300">
                Round Number *
              </label>
              <input
                id="rnd-num"
                type="number"
                min={1}
                max={20}
                required
                value={roundForm.roundNumber}
                onChange={(e) =>
                  setRoundForm({ ...roundForm, roundNumber: Number(e.target.value) || 1 })
                }
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm font-mono text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rnd-day" className="block text-xs font-medium text-zinc-300">
                Day Label
              </label>
              <input
                id="rnd-day"
                type="text"
                maxLength={40}
                value={roundForm.dayLabel}
                onChange={(e) => setRoundForm({ ...roundForm, dayLabel: e.target.value })}
                placeholder="Day 2 · Finale"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="rnd-name" className="block text-xs font-medium text-zinc-300">
              Round Title *
            </label>
            <input
              id="rnd-name"
              type="text"
              required
              maxLength={100}
              value={roundForm.name}
              onChange={(e) => setRoundForm({ ...roundForm, name: e.target.value })}
              placeholder="Live Pitch Off"
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="rnd-status" className="block text-xs font-medium text-zinc-300">
              Round Status
            </label>
            <select
              id="rnd-status"
              value={roundForm.status}
              onChange={(e) =>
                setRoundForm({ ...roundForm, status: e.target.value as CompetitionRoundState })
              }
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            >
              <option value="upcoming">Upcoming</option>
              <option value="active">Live Now (Active)</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="rnd-desc" className="block text-xs font-medium text-zinc-300">
              Short Description
            </label>
            <textarea
              id="rnd-desc"
              rows={2}
              maxLength={400}
              value={roundForm.description}
              onChange={(e) => setRoundForm({ ...roundForm, description: e.target.value })}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={roundForm.isFinale}
              onChange={(e) => setRoundForm({ ...roundForm, isFinale: e.target.checked })}
              className="h-4 w-4 accent-[#A855F7]"
            />
            Designate as Grand Finale round
          </label>

          <div className="flex justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={() => setRoundModalOpen(false)}
              className="rounded-lg border border-white/12 px-4 py-2 text-sm text-zinc-200 hover:bg-white/6"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingRound}
              className="rounded-lg bg-[#9333EA] px-5 py-2 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60"
            >
              {savingRound ? 'Saving…' : editingRound ? 'Save Round' : 'Create Round'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Immutable Team Round History Modal */}
      <Modal
        open={Boolean(historyTeam)}
        onClose={() => setHistoryTeam(null)}
        title={historyTeam ? `Competition History · ${historyTeam.name}` : 'Competition History'}
        description={historyTeam ? `${historyTeam.teamCode} · ${historyTeam.track}` : undefined}
        maxWidthClass="max-w-xl"
      >
        {loadingHistory ? (
          <p className="py-8 text-center text-xs text-zinc-400">Loading history…</p>
        ) : historyRows.length === 0 ? (
          <p className="py-8 text-center text-xs text-zinc-400">
            No round transitions recorded for this team yet.
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.08] max-h-96 overflow-y-auto text-xs">
            {historyRows.map((h) => (
              <li key={h.id} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    R{h.roundNumber} · {h.roundName}
                  </span>
                  <span className="font-mono tabular-nums text-zinc-500">
                    {formatDisplayDate(h.createdAt, true)}
                  </span>
                </div>
                <div className="text-zinc-300">
                  Status: <span className="text-zinc-400">{h.previousStatus}</span> →{' '}
                  <span className="font-semibold text-[#C084FC]">{h.newStatus}</span>
                  {h.newScore !== h.previousScore && (
                    <span className="ml-2 font-mono text-zinc-300">
                      (Score: {formatScore(h.previousScore)} → {formatScore(h.newScore)})
                    </span>
                  )}
                </div>
                {h.note && <p className="text-zinc-400">{h.note}</p>}
                {h.actorEmail && <p className="text-zinc-500 font-mono">By {h.actorEmail}</p>}
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingRound)}
        title="Delete competition round"
        message={
          deletingRound
            ? `Delete Round ${deletingRound.roundNumber} (${deletingRound.name})? Team progress rows for this round will be removed, while team profiles remain preserved.`
            : ''
        }
        confirmLabel="Delete Round"
        busy={savingRound}
        onConfirm={() => void handleDeleteRound()}
        onCancel={() => setDeletingRound(null)}
      />
    </div>
  );
}
