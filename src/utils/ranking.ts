import type {
  CompetitionRound,
  CompetitionStatus,
  LeaderboardEntry,
  RankedLeaderboardEntry,
  RoundStatus,
  ScoreTrend,
  TeamRoundProgress,
} from '../types';

export const QUALIFIER_ROUNDS = [
  {
    key: 'round1' as const,
    roundNumber: 1,
    label: 'Round 1',
    shortLabel: 'R1',
    name: 'Prompt-post',
    day: 'Day 1',
  },
  {
    key: 'round2' as const,
    roundNumber: 2,
    label: 'Round 2',
    shortLabel: 'R2',
    name: 'Hack-the-logo',
    day: 'Day 1',
  },
  {
    key: 'round3' as const,
    roundNumber: 3,
    label: 'Round 3',
    shortLabel: 'R3',
    name: 'Web Command',
    day: 'Day 2 · Finale',
  },
] as const;

export const DEFAULT_COMPETITION_ROUNDS: CompetitionRound[] = [
  {
    id: 'default-round-1',
    roundNumber: 1,
    name: 'Prompt-post',
    dayLabel: 'Day 1',
    description:
      'Creative prompt engineering and rapid visual-narrative ideation under strict evaluation criteria.',
    status: 'completed',
    isFinale: false,
  },
  {
    id: 'default-round-2',
    roundNumber: 2,
    name: 'Hack-the-logo',
    dayLabel: 'Day 1',
    description:
      'Precision design logic, brand deconstruction, and iterative prompt refinement under time pressure.',
    status: 'completed',
    isFinale: false,
  },
  {
    id: 'default-round-3',
    roundNumber: 3,
    name: 'Web Command',
    dayLabel: 'Day 2 · Finale',
    description:
      'A rigorous, full-fledged hackathon-style finale where qualifying teams solve real-world problem statements.',
    status: 'active',
    isFinale: true,
  },
];

/**
 * Encodes a round qualifier state into a non-negative number compatible with
 * the PostgreSQL leaderboard table's numeric rubric columns:
 * 0 = pending, 1 = eliminated, 2 = qualified, 3 = in_progress, 4 = finalist.
 */
export function encodeRoundStatus(status: RoundStatus): number {
  if (status === 'finalist') return 4;
  if (status === 'in_progress') return 3;
  if (status === 'qualified') return 2;
  if (status === 'eliminated') return 1;
  return 0;
}

/**
 * Decodes a stored numeric column value back to a RoundStatus.
 * Legacy numeric scores >= 5 are safely interpreted as 'qualified' so older
 * database rows remain valid without requiring a destructive migration.
 */
export function decodeRoundStatus(value: number): RoundStatus {
  if (!Number.isFinite(value) || value <= 0) return 'pending';
  if (value === 1) return 'eliminated';
  if (value === 2) return 'qualified';
  if (value === 3) return 'in_progress';
  if (value === 4) return 'finalist';
  return 'qualified';
}

export function isRoundCleared(status: RoundStatus): boolean {
  return status === 'qualified' || status === 'finalist';
}

export function formatRoundStatus(status: RoundStatus): string {
  switch (status) {
    case 'finalist':
      return 'Finalist';
    case 'qualified':
      return 'Qualified';
    case 'in_progress':
      return 'In Progress';
    case 'eliminated':
      return 'Eliminated';
    default:
      return 'Pending';
  }
}

export function formatCompetitionStatus(status: CompetitionStatus): string {
  switch (status) {
    case 'finalist':
      return 'Finalist';
    case 'qualified':
      return 'Qualified';
    case 'eliminated':
      return 'Eliminated';
    default:
      return 'In Progress';
  }
}

export function computeQualifierSummary(rounds: {
  round1: RoundStatus;
  round2: RoundStatus;
  round3: RoundStatus;
}): {
  roundsCleared: number;
  stageScore: number;
  stageLabel: string;
  shortStatus: string;
  isEliminated: boolean;
  progressPercent: number;
  currentRoundNumber: number;
  liveStatus: CompetitionStatus;
} {
  const { round1, round2, round3 } = rounds;
  const r1Cleared = isRoundCleared(round1);
  const r2Cleared = isRoundCleared(round2);
  const r3Cleared = isRoundCleared(round3);

  const roundsCleared = (r1Cleared ? 1 : 0) + (r2Cleared ? 1 : 0) + (r3Cleared ? 1 : 0);

  const isEliminated =
    round1 === 'eliminated' || round2 === 'eliminated' || round3 === 'eliminated';

  let stageScore = 1;
  let stageLabel = 'Round 1 Pending';
  let currentRoundNumber = 1;
  let liveStatus: CompetitionStatus = 'in_progress';

  if (round3 === 'finalist') {
    stageScore = 8;
    stageLabel = 'Grand Finale · Finalist';
    currentRoundNumber = 3;
    liveStatus = 'finalist';
  } else if (round3 === 'qualified') {
    stageScore = 7;
    stageLabel = 'Grand Finale Qualified · 3/3';
    currentRoundNumber = 3;
    liveStatus = 'finalist';
  } else if (round3 === 'in_progress') {
    stageScore = 6;
    stageLabel = 'In Round 3 · Grand Finale';
    currentRoundNumber = 3;
    liveStatus = 'in_progress';
  } else if (r2Cleared && round3 === 'pending') {
    stageScore = 5;
    stageLabel = 'In Round 3 · Grand Finale';
    currentRoundNumber = 3;
    liveStatus = round2 === 'finalist' ? 'finalist' : 'qualified';
  } else if (r2Cleared && round3 === 'eliminated') {
    stageScore = 4;
    stageLabel = 'Eliminated · Round 3';
    currentRoundNumber = 3;
    liveStatus = 'eliminated';
  } else if (round2 === 'in_progress') {
    stageScore = 3.5;
    stageLabel = 'In Round 2 · Hack-the-logo';
    currentRoundNumber = 2;
    liveStatus = 'in_progress';
  } else if (r1Cleared && round2 === 'pending') {
    stageScore = 3;
    stageLabel = 'In Round 2 · Hack-the-logo';
    currentRoundNumber = 2;
    liveStatus = 'qualified';
  } else if (r1Cleared && round2 === 'eliminated') {
    stageScore = 2;
    stageLabel = 'Eliminated · Round 2';
    currentRoundNumber = 2;
    liveStatus = 'eliminated';
  } else if (round1 === 'in_progress') {
    stageScore = 1.5;
    stageLabel = 'In Round 1 · Prompt-post';
    currentRoundNumber = 1;
    liveStatus = 'in_progress';
  } else if (round1 === 'eliminated') {
    stageScore = 0;
    stageLabel = 'Eliminated · Round 1';
    currentRoundNumber = 1;
    liveStatus = 'eliminated';
  }

  return {
    roundsCleared,
    stageScore,
    stageLabel,
    shortStatus: `${roundsCleared}/3 Rounds`,
    isEliminated,
    progressPercent: Math.round((roundsCleared / 3) * 100),
    currentRoundNumber,
    liveStatus,
  };
}

/**
 * Computes multi-round team progression across an arbitrary list of competition rounds
 * (3 defaults or 4+ admin-created rounds).
 */
export function computeDynamicRoundSummary(
  rounds: CompetitionRound[],
  statusesByRoundNumber: Record<number, RoundStatus>,
  fallbackThreeRound: { round1: RoundStatus; round2: RoundStatus; round3: RoundStatus }
): {
  roundStatuses: Record<number, RoundStatus>;
  totalRoundsCount: number;
  roundsCleared: number;
  stageScore: number;
  stageLabel: string;
  shortStatus: string;
  isEliminated: boolean;
  progressPercent: number;
  currentRoundNumber: number;
  liveStatus: CompetitionStatus;
} {
  const ordered = [...rounds].sort((a, b) => a.roundNumber - b.roundNumber);
  if (ordered.length === 0) {
    const base = computeQualifierSummary(fallbackThreeRound);
    return {
      ...base,
      roundStatuses: {
        1: fallbackThreeRound.round1,
        2: fallbackThreeRound.round2,
        3: fallbackThreeRound.round3,
      },
      totalRoundsCount: 3,
    };
  }

  const roundStatuses: Record<number, RoundStatus> = {};
  for (const r of ordered) {
    const explicit = statusesByRoundNumber[r.roundNumber];
    if (explicit) {
      roundStatuses[r.roundNumber] = explicit;
    } else if (r.roundNumber === 1) {
      roundStatuses[1] = fallbackThreeRound.round1;
    } else if (r.roundNumber === 2) {
      roundStatuses[2] = fallbackThreeRound.round2;
    } else if (r.roundNumber === 3) {
      roundStatuses[3] = fallbackThreeRound.round3;
    } else {
      roundStatuses[r.roundNumber] = 'pending';
    }
  }

  const totalRoundsCount = ordered.length;
  let roundsCleared = 0;
  let hasFinalist = false;
  let eliminatedRound: CompetitionRound | null = null;
  let highestActiveRound: CompetitionRound | null = null;
  let highestClearedRound: CompetitionRound | null = null;

  for (const r of ordered) {
    const st = roundStatuses[r.roundNumber] ?? 'pending';
    if (isRoundCleared(st)) {
      roundsCleared += 1;
      highestClearedRound = r;
      if (st === 'finalist' || r.isFinale) hasFinalist = true;
    } else if (st === 'in_progress') {
      highestActiveRound = r;
    } else if (st === 'eliminated' && !eliminatedRound) {
      eliminatedRound = r;
    }
  }

  const isEliminated = eliminatedRound !== null && !hasFinalist;
  const lastRound = ordered[ordered.length - 1];
  let currentRoundNumber = ordered[0].roundNumber;
  let liveStatus: CompetitionStatus = 'in_progress';
  let stageLabel = `Round ${currentRoundNumber} Pending`;
  let stageScore = roundsCleared * 4;

  if (hasFinalist) {
    const finRound = ordered.find((r) => roundStatuses[r.roundNumber] === 'finalist') ?? lastRound;
    currentRoundNumber = finRound.roundNumber;
    liveStatus = 'finalist';
    stageLabel =
      roundStatuses[finRound.roundNumber] === 'finalist'
        ? `${finRound.name} · Finalist`
        : `Grand Finale Qualified · ${roundsCleared}/${totalRoundsCount}`;
    stageScore += roundStatuses[finRound.roundNumber] === 'finalist' ? 4 : 3;
  } else if (eliminatedRound) {
    currentRoundNumber = eliminatedRound.roundNumber;
    liveStatus = 'eliminated';
    stageLabel = `Eliminated · Round ${eliminatedRound.roundNumber}`;
    stageScore += 0;
  } else if (highestActiveRound) {
    currentRoundNumber = highestActiveRound.roundNumber;
    liveStatus = 'in_progress';
    stageLabel = `In Round ${highestActiveRound.roundNumber} · ${highestActiveRound.name}`;
    stageScore += 2.5;
  } else if (highestClearedRound) {
    const nextRound = ordered.find((r) => r.roundNumber > highestClearedRound!.roundNumber);
    if (nextRound) {
      currentRoundNumber = nextRound.roundNumber;
      liveStatus = 'qualified';
      stageLabel = `Advanced to Round ${nextRound.roundNumber} · ${nextRound.name}`;
      stageScore += 2;
    } else {
      currentRoundNumber = highestClearedRound.roundNumber;
      liveStatus = 'qualified';
      stageLabel = `All ${totalRoundsCount} Rounds Cleared`;
      stageScore += 3;
    }
  } else {
    stageScore = 1;
    currentRoundNumber = ordered[0].roundNumber;
    liveStatus = 'in_progress';
    stageLabel = `Round ${ordered[0].roundNumber} · ${ordered[0].name}`;
  }

  return {
    roundStatuses,
    totalRoundsCount,
    roundsCleared,
    stageScore,
    stageLabel,
    shortStatus: `${roundsCleared}/${totalRoundsCount} Rounds`,
    isEliminated,
    progressPercent:
      totalRoundsCount > 0 ? Math.round((roundsCleared / totalRoundsCount) * 100) : 0,
    currentRoundNumber,
    liveStatus,
  };
}

export function computeTotalScore(params: {
  innovationScore: number;
  architectureScore: number;
  executionScore: number;
  bonusPoints: number;
}): number {
  const sum =
    sanitizeScore(params.innovationScore, 1000) +
    sanitizeScore(params.architectureScore, 1000) +
    sanitizeScore(params.executionScore, 1000) +
    sanitizeScore(params.bonusPoints, 2000);
  return Math.round(sum * 100) / 100;
}

export function sanitizeScore(value: number, max: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (value > max) return max;
  return Math.round(value * 100) / 100;
}

export function computeTrend(previousTotal: number, nextTotal: number): {
  delta: number;
  trend: ScoreTrend;
} {
  const delta = Math.round((nextTotal - previousTotal) * 100) / 100;
  if (delta > 0) return { delta, trend: 'up' };
  if (delta < 0) return { delta, trend: 'down' };
  return { delta: 0, trend: 'steady' };
}

export interface RankLeaderboardOptions {
  rounds?: CompetitionRound[];
  roundProgress?: TeamRoundProgress[];
}

/**
 * Sorts leaderboard entries by configured automatic scoring rules:
 * 1. roundsCleared descending
 * 2. stageScore descending (finalist > qualified > in_progress > eliminated)
 * 3. effectiveScore (numericScore / sum of round scores) descending
 * 4. teamName alphabetically ascending
 *
 * Then applies any active admin manual ranking overrides (`manualOverride && manualRank >= 1`).
 * Pinned teams occupy their target 1-indexed slot without being overwritten by automatic score
 * or round updates. Standard competition ranking is used on automatic ties when no overrides conflict.
 */
export function rankLeaderboard(
  entries: LeaderboardEntry[],
  options?: RankLeaderboardOptions
): RankedLeaderboardEntry[] {
  if (entries.length === 0) return [];

  const rounds = options?.rounds && options.rounds.length > 0 ? options.rounds : undefined;
  const roundNumberById = new Map<string, number>();
  if (rounds) {
    for (const r of rounds) roundNumberById.set(r.id, r.roundNumber);
  }

  const progressByTeam = new Map<string, { statuses: Record<number, RoundStatus>; scoreSum: number }>();
  if (options?.roundProgress) {
    for (const p of options.roundProgress) {
      const rNum = roundNumberById.get(p.roundId);
      if (!rNum) continue;
      const bucket = progressByTeam.get(p.teamId) ?? { statuses: {}, scoreSum: 0 };
      bucket.statuses[rNum] = p.status;
      if (Number.isFinite(p.score) && p.score > 0) {
        bucket.scoreSum += p.score;
      }
      progressByTeam.set(p.teamId, bucket);
    }
  }

  const enriched = entries.map((entry) => {
    const fallbackR1 = decodeRoundStatus(entry.innovationScore);
    const fallbackR2 = decodeRoundStatus(entry.architectureScore);
    const fallbackR3 = decodeRoundStatus(entry.executionScore);
    const teamProg = progressByTeam.get(entry.teamId);

    const summary = rounds
      ? computeDynamicRoundSummary(rounds, teamProg?.statuses ?? {}, {
          round1: fallbackR1,
          round2: fallbackR2,
          round3: fallbackR3,
        })
      : {
          ...computeQualifierSummary({
            round1: fallbackR1,
            round2: fallbackR2,
            round3: fallbackR3,
          }),
          roundStatuses: { 1: fallbackR1, 2: fallbackR2, 3: fallbackR3 },
          totalRoundsCount: 3,
        };

    const round1 = summary.roundStatuses[1] ?? fallbackR1;
    const round2 = summary.roundStatuses[2] ?? fallbackR2;
    const round3 = summary.roundStatuses[3] ?? fallbackR3;

    const explicitNumeric =
      typeof entry.numericScore === 'number' && Number.isFinite(entry.numericScore)
        ? Math.max(0, entry.numericScore)
        : 0;
    const progressSum = teamProg ? Math.round(teamProg.scoreSum * 100) / 100 : 0;
    const bonusFallback =
      explicitNumeric === 0 && progressSum === 0 && entry.bonusPoints > 0 ? entry.bonusPoints : 0;
    const effectiveScore =
      explicitNumeric > 0 ? explicitNumeric : progressSum > 0 ? progressSum : bonusFallback;

    const isManualOverride = Boolean(
      entry.manualOverride &&
        typeof entry.manualRank === 'number' &&
        Number.isInteger(entry.manualRank) &&
        entry.manualRank >= 1
    );

    return {
      entry,
      round1,
      round2,
      round3,
      summary,
      effectiveScore,
      isManualOverride,
      manualRank: isManualOverride ? (entry.manualRank as number) : null,
    };
  });

  // 1. Compute deterministic automatic sort order
  const autoSorted = [...enriched].sort((a, b) => {
    if (b.summary.roundsCleared !== a.summary.roundsCleared) {
      return b.summary.roundsCleared - a.summary.roundsCleared;
    }
    if (b.summary.stageScore !== a.summary.stageScore) {
      return b.summary.stageScore - a.summary.stageScore;
    }
    if (b.effectiveScore !== a.effectiveScore) {
      return b.effectiveScore - a.effectiveScore;
    }
    return a.entry.teamName.localeCompare(b.entry.teamName);
  });

  const autoRankByTeamId = new Map<string, number>();
  autoSorted.forEach((item, idx) => {
    let autoRank = idx + 1;
    if (
      idx > 0 &&
      autoSorted[idx - 1].summary.roundsCleared === item.summary.roundsCleared &&
      autoSorted[idx - 1].summary.stageScore === item.summary.stageScore &&
      autoSorted[idx - 1].effectiveScore === item.effectiveScore
    ) {
      autoRank =
        autoSorted.findIndex(
          (candidate) =>
            candidate.summary.roundsCleared === item.summary.roundsCleared &&
            candidate.summary.stageScore === item.summary.stageScore &&
            candidate.effectiveScore === item.effectiveScore
        ) + 1;
    }
    autoRankByTeamId.set(item.entry.teamId, autoRank);
  });

  const hasAnyOverride = autoSorted.some((item) => item.isManualOverride);
  const total = autoSorted.length;

  let finalOrder = autoSorted;
  if (hasAnyOverride) {
    const slots: Array<(typeof autoSorted)[number] | null> = new Array(total).fill(null);
    const pinned = autoSorted
      .filter((item) => item.isManualOverride && item.manualRank !== null)
      .sort((a, b) => {
        const diff = (a.manualRank ?? total) - (b.manualRank ?? total);
        if (diff !== 0) return diff;
        const tA = a.entry.overrideUpdatedAt ? a.entry.overrideUpdatedAt.getTime() : 0;
        const tB = b.entry.overrideUpdatedAt ? b.entry.overrideUpdatedAt.getTime() : 0;
        if (tB !== tA) return tB - tA;
        return a.entry.teamName.localeCompare(b.entry.teamName);
      });
    const unpinned = autoSorted.filter((item) => !item.isManualOverride);

    for (const item of pinned) {
      let targetIdx = Math.min(Math.max((item.manualRank ?? 1) - 1, 0), total - 1);
      if (slots[targetIdx] !== null) {
        // Find nearest open slot (preferring downward, then upward)
        let placed = false;
        for (let offset = 1; offset < total; offset++) {
          if (targetIdx + offset < total && slots[targetIdx + offset] === null) {
            targetIdx = targetIdx + offset;
            placed = true;
            break;
          }
          if (targetIdx - offset >= 0 && slots[targetIdx - offset] === null) {
            targetIdx = targetIdx - offset;
            placed = true;
            break;
          }
        }
        if (!placed) continue;
      }
      slots[targetIdx] = item;
    }

    let cursor = 0;
    for (let i = 0; i < total; i++) {
      if (slots[i] === null && cursor < unpinned.length) {
        slots[i] = unpinned[cursor++];
      }
    }
    finalOrder = slots.filter((s): s is (typeof autoSorted)[number] => s !== null);
  }

  return finalOrder.map((item, idx) => {
    const autoRank = autoRankByTeamId.get(item.entry.teamId) ?? idx + 1;
    // When manual overrides are active, display exact sequential slot positions (1..N)
    // so admins can unambiguously move any team up/down to an exact rank.
    const rank = hasAnyOverride ? idx + 1 : autoRank;

    return {
      ...item.entry,
      rank,
      autoRank,
      isManualOverride: item.isManualOverride,
      effectiveScore: item.effectiveScore,
      basePoints: item.summary.roundsCleared,
      percentOfLeader: item.summary.progressPercent,
      round1: item.round1,
      round2: item.round2,
      round3: item.round3,
      roundStatuses: item.summary.roundStatuses,
      totalRoundsCount: item.summary.totalRoundsCount,
      roundsCleared: item.summary.roundsCleared,
      currentRoundNumber: item.summary.currentRoundNumber,
      liveStatus: item.summary.liveStatus,
      stageScore: item.summary.stageScore,
      stageLabel: item.summary.stageLabel,
      shortStatus: item.summary.shortStatus,
      isEliminated: item.summary.isEliminated,
      progressPercent: item.summary.progressPercent,
    };
  });
}

export interface RankMovePlan {
  targetTeamId: string;
  targetTeamName: string;
  previousRank: number;
  newRank: number;
  displacedTeamId?: string;
  displacedTeamName?: string;
  displacedNewRank?: number;
}

/**
 * Pure helper to move a team one slot up or down in the current ranked leaderboard.
 * If the neighbor is also manually pinned, swaps their pinned slots cleanly.
 */
export function computeMoveRankOverride(
  ranked: RankedLeaderboardEntry[],
  teamId: string,
  direction: 'up' | 'down'
): RankMovePlan | null {
  const currentIdx = ranked.findIndex((r) => r.teamId === teamId);
  if (currentIdx === -1) return null;

  const targetIdx = direction === 'up' ? currentIdx - 1 : currentIdx + 1;
  if (targetIdx < 0 || targetIdx >= ranked.length) return null;

  const current = ranked[currentIdx];
  const neighbor = ranked[targetIdx];

  return {
    targetTeamId: current.teamId,
    targetTeamName: current.teamName,
    previousRank: currentIdx + 1,
    newRank: targetIdx + 1,
    ...(neighbor.isManualOverride
      ? {
          displacedTeamId: neighbor.teamId,
          displacedTeamName: neighbor.teamName,
          displacedNewRank: currentIdx + 1,
        }
      : {}),
  };
}

export function formatScore(score: number): string {
  if (!Number.isFinite(score)) return '0';
  return Number.isInteger(score) ? score.toLocaleString('en-US') : score.toFixed(1);
}

export function formatQualifierCount(value: number, totalRounds = 3): string {
  const total = Math.max(1, Math.round(totalRounds));
  if (!Number.isFinite(value) || value <= 0) return `0 / ${total} Rounds`;
  if (value > total) return `${total} / ${total} Rounds`;
  return `${Math.round(value)} / ${total} Rounds`;
}

export function formatOrdinal(rank: number): string {
  const mod100 = rank % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rank}th`;
  switch (rank % 10) {
    case 1:
      return `${rank}st`;
    case 2:
      return `${rank}nd`;
    case 3:
      return `${rank}rd`;
    default:
      return `${rank}th`;
  }
}
