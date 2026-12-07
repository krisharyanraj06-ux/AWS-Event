import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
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
import type { RoundStatus } from '../types';
import { QUALIFIER_ROUNDS } from '../utils/ranking';
import { formatRelativeTime } from '../utils/countdown';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

type StageFilter = 'all' | 'r3' | 'r2' | 'r1' | 'eliminated';

function RoundStatusCell({ status }: { status: RoundStatus }) {
  if (status === 'qualified') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Qualified
      </span>
    );
  }
  if (status === 'eliminated') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Not Qualified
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

export function LeaderboardPage() {
  useDocumentTitle('Qualifier Standings');
  const {
    leaderboard,
    loading,
    hasLiveDatabaseData,
    isShowingSampleData,
    setShowSampleWhenEmpty,
    lastSyncedAt,
  } = useEventData();

  const [search, setSearch] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<string>('All');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');

  const tracks = useMemo(() => {
    const unique = Array.from(new Set(leaderboard.map((e) => e.track).filter(Boolean))).sort();
    return ['All', ...unique];
  }, [leaderboard]);

  const roundCounts = useMemo(() => {
    const total = leaderboard.length;
    const r1 = leaderboard.filter((e) => e.round1 === 'qualified').length;
    const r2 = leaderboard.filter((e) => e.round2 === 'qualified').length;
    const r3 = leaderboard.filter((e) => e.round3 === 'qualified').length;
    return { total, r1, r2, r3 };
  }, [leaderboard]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leaderboard.filter((entry) => {
      if (selectedTrack !== 'All' && entry.track !== selectedTrack) return false;
      if (stageFilter === 'r3' && entry.round3 !== 'qualified') return false;
      if (stageFilter === 'r2' && entry.round2 !== 'qualified') return false;
      if (stageFilter === 'r1' && entry.round1 !== 'qualified') return false;
      if (stageFilter === 'eliminated' && !entry.isEliminated) return false;
      if (!q) return true;
      return (
        entry.teamName.toLowerCase().includes(q) ||
        entry.teamCode.toLowerCase().includes(q) ||
        entry.track.toLowerCase().includes(q) ||
        entry.stageLabel.toLowerCase().includes(q) ||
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

  const stageSummaryCards = [
    {
      index: '01.',
      round: QUALIFIER_ROUNDS[0],
      qualifiedCount: roundCounts.r1,
      accentText: 'text-[#38BDF8]',
      isFinale: false,
      filterId: 'r1' as StageFilter,
    },
    {
      index: '02.',
      round: QUALIFIER_ROUNDS[1],
      qualifiedCount: roundCounts.r2,
      accentText: 'text-purple-300',
      isFinale: false,
      filterId: 'r2' as StageFilter,
    },
    {
      index: '03.',
      round: QUALIFIER_ROUNDS[2],
      qualifiedCount: roundCounts.r3,
      accentText: 'text-[#A855F7]',
      isFinale: true,
      filterId: 'r3' as StageFilter,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-10">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-8">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-zinc-400">
            <span className="text-[#A855F7]">
              {hasLiveDatabaseData
                ? 'Live Three-Round Qualifier'
                : isShowingSampleData
                  ? 'Sample Preview'
                  : 'Live Database'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{leaderboard.length} participating teams</span>
            {lastSyncedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Updated {formatRelativeTime(lastSyncedAt)}</span>
              </>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Three-round qualifier standings
          </h1>
          <p className="text-sm sm:text-base text-zinc-300">
            Track live team progression across PromptPixel 2.0&apos;s three knockout stages —
            Prompt-post, Hack-the-logo, and the Web Command Grand Finale.
          </p>
        </div>

        {!hasLiveDatabaseData && (
          <button
            type="button"
            onClick={() => setShowSampleWhenEmpty(!isShowingSampleData)}
            className="glass-nav-item self-start md:self-auto rounded-lg px-4 py-2 text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap shrink-0"
          >
            {isShowingSampleData ? 'Show empty live state' : 'Preview sample qualifiers'}
          </button>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={6} />
      ) : leaderboard.length === 0 ? (
        <EmptyState
          icon={<Trophy className="h-6 w-6 text-[#A855F7]" aria-hidden="true" />}
          title="No qualifier updates posted yet"
          description="Round 1, Round 2, and Grand Finale qualification statuses will appear here automatically as judges advance teams."
          action={
            !hasLiveDatabaseData ? (
              <button
                type="button"
                onClick={() => setShowSampleWhenEmpty(true)}
                className="rounded-lg bg-[#9333EA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors"
              >
                Preview sample qualifiers
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* 3-Round Qualifier Stage Summary Strip */}
          <section aria-label="Three round qualifier overview" className="grid gap-5 md:grid-cols-3">
            {stageSummaryCards.map(({ index, round, qualifiedCount, accentText, isFinale, filterId }, idx) => {
              const isSelected = stageFilter === filterId;
              const pct = roundCounts.total > 0 ? Math.round((qualifiedCount / roundCounts.total) * 100) : 0;

              return (
                <motion.button
                  key={round.key}
                  type="button"
                  onClick={() => setStageFilter(isSelected ? 'all' : filterId)}
                  aria-pressed={isSelected}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: idx * 0.05 }}
                  className={`glass-card group rounded-xl p-6 text-left flex flex-col justify-between overflow-hidden ${
                    isSelected
                      ? '!border-[#A855F7]/70'
                      : isFinale
                        ? '!border-[#A855F7]/35'
                        : ''
                  }`}
                >
                  {isFinale && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#A855F7]/80 to-transparent"
                    />
                  )}
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-zinc-500">{index}</span>
                      <span className={`font-medium ${accentText}`}>
                        {round.day} · {round.label}
                      </span>
                    </div>
                    <h2 className="mt-3 text-xl font-bold text-white group-hover:text-[#C084FC] transition-colors">
                      {round.name}
                    </h2>
                  </div>

                  <div className="mt-5 pt-4 border-t border-white/[0.08] space-y-2.5 w-full">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono tabular-nums text-2xl font-bold text-white">
                        {qualifiedCount}
                        <span className="ml-1 text-xs font-normal text-zinc-400">
                          / {roundCounts.total} qualified
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-xs text-zinc-400">{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isFinale ? 'bg-[#A855F7]' : idx === 1 ? 'bg-purple-400/90' : 'bg-[#38BDF8]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </section>

          {/* Search & Interactive Stage Filters */}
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
                aria-label="Filter by qualifier stage"
                className="inline-flex flex-wrap items-center rounded-lg border border-white/10 bg-[#0a0a0e] p-1"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'r3', label: 'R3 Finale' },
                    { id: 'r2', label: 'R2 Cleared' },
                    { id: 'r1', label: 'R1 Cleared' },
                    { id: 'eliminated', label: 'Eliminated' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStageFilter(tab.id)}
                    aria-pressed={stageFilter === tab.id}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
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

          {/* Full 3-Round Qualifier Table */}
          {filtered.length === 0 ? (
            <EmptyState
              title="No matching teams found"
              description="Try clearing your search query or switching the selected round filter."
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
                <table className="w-full min-w-[820px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs font-medium text-zinc-400">
                      <th scope="col" className="py-3.5 pl-6 pr-3 w-16">#</th>
                      <th scope="col" className="py-3.5 px-3">Team &amp; Members</th>
                      <th scope="col" className="py-3.5 px-3">
                        <div>Round 1</div>
                        <div className="text-[11px] font-normal text-zinc-500">Prompt-post</div>
                      </th>
                      <th scope="col" className="py-3.5 px-3">
                        <div>Round 2</div>
                        <div className="text-[11px] font-normal text-zinc-500">Hack-the-logo</div>
                      </th>
                      <th scope="col" className="py-3.5 px-3">
                        <div>Round 3</div>
                        <div className="text-[11px] font-normal text-zinc-500">Web Command</div>
                      </th>
                      <th scope="col" className="py-3.5 pl-3 pr-6 w-52 text-right">
                        Progression
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-sm">
                    {filtered.map((entry) => {
                      const isFinaleQualified = entry.round3 === 'qualified';
                      const rankColor = isFinaleQualified
                        ? 'text-[#A855F7]'
                        : entry.round2 === 'qualified'
                          ? 'text-purple-300'
                          : entry.round1 === 'qualified'
                            ? 'text-[#38BDF8]'
                            : 'text-zinc-500';

                      return (
                        <tr
                          key={entry.id}
                          className={`transition-colors hover:bg-purple-500/[0.05] ${
                            isFinaleQualified ? 'bg-purple-500/[0.03]' : ''
                          }`}
                        >
                          <td className={`py-4 pl-6 pr-3 font-mono tabular-nums font-bold ${rankColor}`}>
                            #{entry.rank}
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
                          <td className="py-4 px-3">
                            <RoundStatusCell status={entry.round1} />
                          </td>
                          <td className="py-4 px-3">
                            <RoundStatusCell status={entry.round2} />
                          </td>
                          <td className="py-4 px-3">
                            <RoundStatusCell status={entry.round3} />
                          </td>
                          <td className="py-4 pl-3 pr-6 text-right">
                            <div className="font-mono tabular-nums text-xs font-semibold text-white">
                              {entry.shortStatus}
                            </div>
                            <div className="mt-1.5 flex items-center justify-end gap-1" aria-hidden="true">
                              {[entry.round1, entry.round2, entry.round3].map((st, sIdx) => (
                                <span
                                  key={sIdx}
                                  className={`h-1.5 w-10 rounded-full ${
                                    st === 'qualified'
                                      ? 'bg-[#A855F7]'
                                      : st === 'eliminated'
                                        ? 'bg-rose-500/75'
                                        : 'bg-white/[0.1]'
                                  }`}
                                />
                              ))}
                            </div>
                            <div className="mt-1 text-[11px] text-zinc-400">
                              {entry.stageLabel}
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
