import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  Award,
  CheckCircle2,
  Clock,
  Search,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { useEventData } from '../context/EventDataContext';
import { EmptyState } from '../components/EmptyState';
import { TableSkeleton } from '../components/LoadingSkeleton';
import type { CompetitionStatus, RoundStatus } from '../types';
import {
  formatCompetitionStatus,
  formatScore,
  isRoundCleared,
} from '../utils/ranking';
import { formatRelativeTime } from '../utils/countdown';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

type StageFilter = 'all' | 'finalist' | 'qualified' | 'in_progress' | 'eliminated' | `round:${number}`;

function RoundStatusCell({ status }: { status: RoundStatus }) {
  if (status === 'finalist') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C084FC] whitespace-nowrap">
        <Award className="h-3.5 w-3.5 shrink-0 text-[#A855F7]" aria-hidden="true" />
        Finalist
      </span>
    );
  }
  if (status === 'qualified') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Qualified
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#38BDF8] whitespace-nowrap">
        <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        In Progress
      </span>
    );
  }
  if (status === 'eliminated') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Eliminated
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 whitespace-nowrap">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Pending
    </span>
  );
}

const LIVE_STATUS_COLOR: Record<CompetitionStatus, string> = {
  finalist: 'text-[#C084FC]',
  qualified: 'text-emerald-400',
  in_progress: 'text-[#38BDF8]',
  eliminated: 'text-rose-400',
};

export function LeaderboardPage() {
  useDocumentTitle('Live Leaderboard & Qualifiers');
  const {
    leaderboard,
    competitionRounds,
    loading,
    hasLiveDatabaseData,
    isShowingSampleData,
    setShowSampleWhenEmpty,
    lastSyncedAt,
  } = useEventData();

  const [search, setSearch] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<string>('All');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');

  const orderedRounds = useMemo(
    () => [...competitionRounds].sort((a, b) => a.roundNumber - b.roundNumber),
    [competitionRounds]
  );

  const tracks = useMemo(() => {
    const unique = Array.from(new Set(leaderboard.map((e) => e.track).filter(Boolean))).sort();
    return ['All', ...unique];
  }, [leaderboard]);

  const roundClearedCounts = useMemo(() => {
    const map = new Map<number, number>();
    for (const r of orderedRounds) {
      const count = leaderboard.filter((entry) =>
        isRoundCleared(entry.roundStatuses[r.roundNumber] ?? 'pending')
      ).length;
      map.set(r.roundNumber, count);
    }
    return map;
  }, [leaderboard, orderedRounds]);

  const statusCounts = useMemo(() => {
    let finalist = 0;
    let qualified = 0;
    let inProgress = 0;
    let eliminated = 0;
    for (const entry of leaderboard) {
      if (entry.liveStatus === 'finalist') finalist += 1;
      else if (entry.liveStatus === 'qualified') qualified += 1;
      else if (entry.liveStatus === 'eliminated') eliminated += 1;
      else inProgress += 1;
    }
    return { finalist, qualified, inProgress, eliminated };
  }, [leaderboard]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leaderboard.filter((entry) => {
      if (selectedTrack !== 'All' && entry.track !== selectedTrack) return false;

      if (stageFilter.startsWith('round:')) {
        const targetRound = Number(stageFilter.slice(6));
        if (!isRoundCleared(entry.roundStatuses[targetRound] ?? 'pending')) return false;
      } else if (stageFilter === 'finalist' && entry.liveStatus !== 'finalist') {
        return false;
      } else if (stageFilter === 'qualified' && entry.liveStatus !== 'qualified') {
        return false;
      } else if (stageFilter === 'in_progress' && entry.liveStatus !== 'in_progress') {
        return false;
      } else if (stageFilter === 'eliminated' && entry.liveStatus !== 'eliminated') {
        return false;
      }

      if (!q) return true;
      return (
        entry.teamName.toLowerCase().includes(q) ||
        entry.teamCode.toLowerCase().includes(q) ||
        entry.track.toLowerCase().includes(q) ||
        entry.stageLabel.toLowerCase().includes(q) ||
        formatCompetitionStatus(entry.liveStatus).toLowerCase().includes(q) ||
        entry.members.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [leaderboard, search, selectedTrack, stageFilter]);

  const hasActiveFilters = search.trim() !== '' || selectedTrack !== 'All' || stageFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setSelectedTrack('All');
    setStageFilter('all');
  };

  const summaryGridCols =
    orderedRounds.length >= 4
      ? 'grid gap-5 sm:grid-cols-2 lg:grid-cols-4'
      : orderedRounds.length === 2
        ? 'grid gap-5 md:grid-cols-2'
        : 'grid gap-5 md:grid-cols-3';

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-10">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-8">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-zinc-400">
            <span className="text-[#A855F7]">
              {hasLiveDatabaseData
                ? 'Live Realtime Standings'
                : isShowingSampleData
                  ? 'Sample Preview'
                  : 'Live Database'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{leaderboard.length} teams</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{orderedRounds.length} rounds</span>
            {lastSyncedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Updated {formatRelativeTime(lastSyncedAt)}</span>
              </>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Live leaderboard &amp; qualifiers
          </h1>
          <p className="text-sm sm:text-base text-zinc-300">
            Real-time team rankings, judge scores, and round-by-round qualification progression
            across {orderedRounds.map((r) => r.name).join(', ')}.
          </p>
        </div>

        {!hasLiveDatabaseData && (
          <button
            type="button"
            onClick={() => setShowSampleWhenEmpty(!isShowingSampleData)}
            className="glass-nav-item self-start md:self-auto rounded-lg px-4 py-2 text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap shrink-0"
          >
            {isShowingSampleData ? 'Show empty live state' : 'Preview sample leaderboard'}
          </button>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={6} />
      ) : leaderboard.length === 0 ? (
        <EmptyState
          icon={<Trophy className="h-6 w-6 text-[#A855F7]" aria-hidden="true" />}
          title="No qualifier updates posted yet"
          description="Live round statuses, scores, and rankings will appear here automatically as judges evaluate teams."
          action={
            !hasLiveDatabaseData ? (
              <button
                type="button"
                onClick={() => setShowSampleWhenEmpty(true)}
                className="rounded-lg bg-[#9333EA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors"
              >
                Preview sample leaderboard
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Dynamic Competition Round Summary Strip */}
          <section aria-label="Competition rounds overview" className={summaryGridCols}>
            {orderedRounds.map((round, idx) => {
              const filterId: StageFilter = `round:${round.roundNumber}`;
              const isSelected = stageFilter === filterId;
              const qualifiedCount = roundClearedCounts.get(round.roundNumber) ?? 0;
              const pct =
                leaderboard.length > 0
                  ? Math.round((qualifiedCount / leaderboard.length) * 100)
                  : 0;
              const accentText = round.isFinale
                ? 'text-[#A855F7]'
                : idx % 2 === 1
                  ? 'text-purple-300'
                  : 'text-[#38BDF8]';
              const barColor = round.isFinale
                ? 'bg-[#A855F7]'
                : idx % 2 === 1
                  ? 'bg-purple-400/90'
                  : 'bg-[#38BDF8]';

              return (
                <motion.button
                  key={round.id}
                  type="button"
                  onClick={() => setStageFilter(isSelected ? 'all' : filterId)}
                  aria-pressed={isSelected}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: idx * 0.04 }}
                  className={`glass-card group rounded-xl p-6 text-left flex flex-col justify-between overflow-hidden ${
                    isSelected
                      ? '!border-[#A855F7]/75'
                      : round.isFinale
                        ? '!border-[#A855F7]/35'
                        : ''
                  }`}
                >
                  {round.isFinale && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#A855F7]/80 to-transparent"
                    />
                  )}
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-zinc-500">
                        {String(round.roundNumber).padStart(2, '0')}.
                      </span>
                      <span className={`font-medium ${accentText}`}>
                        {round.dayLabel} · Round {round.roundNumber}
                      </span>
                    </div>
                    <h2 className="mt-3 text-xl font-bold text-white group-hover:text-[#C084FC] transition-colors">
                      {round.name}
                    </h2>
                    <div className="mt-1 text-[11px] text-zinc-500 capitalize">
                      {round.status === 'active'
                        ? 'Active round'
                        : round.status === 'completed'
                          ? 'Round completed'
                          : 'Upcoming round'}
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-white/[0.08] space-y-2.5 w-full">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono tabular-nums text-2xl font-bold text-white">
                        {qualifiedCount}
                        <span className="ml-1 text-xs font-normal text-zinc-400">
                          / {leaderboard.length} {round.isFinale ? 'finalists' : 'cleared'}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-xs text-zinc-400">{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </section>

          {/* Search & Interactive Status Filters */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search team, ID, or member…"
                aria-label="Search qualifying teams"
                className="w-full rounded-lg border border-white/12 bg-[#0a0a0e] pl-10 pr-9 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#A855F7] focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="lb-track-filter" className="text-xs text-zinc-400 whitespace-nowrap">
                  Track
                </label>
                <select
                  id="lb-track-filter"
                  value={selectedTrack}
                  onChange={(e) => setSelectedTrack(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#0a0a0e] px-3 py-2 text-xs font-medium text-white focus:border-[#A855F7] focus:outline-none"
                >
                  {tracks.map((track) => (
                    <option key={track} value={track}>
                      {track}
                    </option>
                  ))}
                </select>
              </div>

              <div
                role="group"
                aria-label="Filter by qualification status"
                className="inline-flex flex-wrap items-center rounded-lg border border-white/10 bg-[#0a0a0e] p-1"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'finalist', label: `Finalists (${statusCounts.finalist})` },
                    { id: 'qualified', label: `Qualified (${statusCounts.qualified})` },
                    { id: 'in_progress', label: `In Progress (${statusCounts.inProgress})` },
                    { id: 'eliminated', label: `Eliminated (${statusCounts.eliminated})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStageFilter(tab.id)}
                    aria-pressed={stageFilter === tab.id}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                      stageFilter === tab.id
                        ? 'bg-[#9333EA] text-white font-semibold'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {stageFilter.startsWith('round:') && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#A855F7]/30 bg-purple-500/[0.06] px-4 py-2 text-xs text-zinc-200">
              <span>
                Showing teams who cleared{' '}
                <strong className="text-white">Round {stageFilter.slice(6)}</strong>.
              </span>
              <button
                type="button"
                onClick={() => setStageFilter('all')}
                className="font-semibold text-[#C084FC] hover:text-white"
              >
                Show all rounds
              </button>
            </div>
          )}

          {/* Full Live Leaderboard Table */}
          {filtered.length === 0 ? (
            <EmptyState
              title="No matching teams found"
              description="Try clearing your search query or switching the selected stage filter."
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-white hover:bg-white/6 transition-colors"
                  >
                    Reset filters
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="glass-panel overflow-hidden rounded-xl">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs font-medium text-zinc-400">
                      <th scope="col" className="py-3.5 pl-6 pr-3 w-20">#</th>
                      <th scope="col" className="py-3.5 px-3">Team &amp; Members</th>
                      {orderedRounds.map((round) => (
                        <th key={round.id} scope="col" className="py-3.5 px-3 whitespace-nowrap">
                          <div>Round {round.roundNumber}</div>
                          <div className="text-[11px] font-normal text-zinc-500">{round.name}</div>
                        </th>
                      ))}
                      <th scope="col" className="py-3.5 px-3 text-right whitespace-nowrap w-24">
                        Score
                      </th>
                      <th scope="col" className="py-3.5 pl-3 pr-6 w-48 text-right whitespace-nowrap">
                        Status &amp; Rounds
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-sm">
                    {filtered.map((entry) => {
                      const isFinalist = entry.liveStatus === 'finalist';
                      const rankColor = isFinalist
                        ? 'text-[#A855F7]'
                        : entry.liveStatus === 'qualified'
                          ? 'text-emerald-400'
                          : entry.liveStatus === 'in_progress'
                            ? 'text-[#38BDF8]'
                            : 'text-zinc-500';

                      return (
                        <tr
                          key={entry.id}
                          className={`transition-colors hover:bg-purple-500/[0.05] ${
                            isFinalist ? 'bg-purple-500/[0.03]' : ''
                          }`}
                        >
                          <td className="py-4 pl-6 pr-3 whitespace-nowrap">
                            <div className={`font-mono tabular-nums font-bold ${rankColor}`}>
                              #{entry.rank}
                            </div>
                            {entry.isManualOverride && (
                              <div
                                className="mt-0.5 font-mono text-[10px] text-purple-300/80"
                                title={entry.overrideReason || 'Organizer adjusted standing'}
                              >
                                Adjusted
                              </div>
                            )}
                          </td>
                          <td className="py-4 px-3">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span className="font-semibold text-white">{entry.teamName}</span>
                              <span className="font-mono text-xs text-zinc-500">
                                {entry.teamCode}
                              </span>
                              <span className="text-xs text-zinc-500">· {entry.track}</span>
                            </div>
                            <p className="mt-0.5 text-xs text-zinc-400 truncate max-w-xs">
                              {entry.members.join(' · ')}
                            </p>
                          </td>
                          {orderedRounds.map((round) => (
                            <td key={round.id} className="py-4 px-3">
                              <RoundStatusCell
                                status={entry.roundStatuses[round.roundNumber] ?? 'pending'}
                              />
                            </td>
                          ))}
                          <td className="py-4 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className="text-sm font-semibold text-white">
                              {formatScore(entry.effectiveScore)}
                            </span>
                            <span className="ml-1 text-[11px] text-zinc-500">pts</span>
                          </td>
                          <td className="py-4 pl-3 pr-6 text-right">
                            <div
                              className={`text-xs font-semibold whitespace-nowrap ${LIVE_STATUS_COLOR[entry.liveStatus]}`}
                            >
                              R{entry.currentRoundNumber} · {formatCompetitionStatus(entry.liveStatus)}
                            </div>
                            <div
                              className="mt-1.5 flex items-center justify-end gap-1"
                              aria-hidden="true"
                            >
                              {orderedRounds.map((r) => {
                                const st = entry.roundStatuses[r.roundNumber] ?? 'pending';
                                return (
                                  <span
                                    key={r.id}
                                    className={`h-1.5 rounded-full ${
                                      orderedRounds.length > 3 ? 'w-7' : 'w-9'
                                    } ${
                                      st === 'finalist'
                                        ? 'bg-[#A855F7]'
                                        : st === 'qualified'
                                          ? 'bg-emerald-400'
                                          : st === 'in_progress'
                                            ? 'bg-[#38BDF8]'
                                            : st === 'eliminated'
                                              ? 'bg-rose-500/75'
                                              : 'bg-white/[0.1]'
                                    }`}
                                  />
                                );
                              })}
                            </div>
                            <div className="mt-1 font-mono tabular-nums text-[11px] text-zinc-400">
                              {entry.shortStatus}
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
        </>
      )}
    </div>
  );
}
