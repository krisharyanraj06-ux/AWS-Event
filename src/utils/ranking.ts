import type {
  LeaderboardEntry,
  RankedLeaderboardEntry,
  RoundStatus,
  ScoreTrend,
} from '../types';

export const QUALIFIER_ROUNDS = [
  {
    key: 'round1' as const,
    label: 'Round 1',
    shortLabel: 'R1',
    name: 'Prompt-post',
    day: 'Day 1',
  },
  {
    key: 'round2' as const,
    label: 'Round 2',
    shortLabel: 'R2',
    name: 'Hack-the-logo',
    day: 'Day 1',
  },
  {
    key: 'round3' as const,
    label: 'Round 3',
    shortLabel: 'R3',
    name: 'Web Command',
    day: 'Day 2 · Finale',
  },
] as const;

/**
 * Encodes a round qualifier state into a non-negative number compatible with
 * the PostgreSQL leaderboard table's numeric rubric columns:
 * 2 = qualified, 1 = eliminated, 0 = pending.
 */
export function encodeRoundStatus(status: RoundStatus): number {
  if (status === 'qualified') return 2;
  if (status === 'eliminated') return 1;
  return 0;
}

/**
 * Decodes a stored numeric column value back to a RoundStatus.
 * Legacy scores >= 2 are safely interpreted as 'qualified' so older database
 * rows remain valid without requiring a destructive migration.
 */
export function decodeRoundStatus(value: number): RoundStatus {
  if (!Number.isFinite(value) || value <= 0) return 'pending';
  if (value === 1) return 'eliminated';
  return 'qualified';
}

export function formatRoundStatus(status: RoundStatus): string {
  switch (status) {
    case 'qualified':
      return 'Qualified';
    case 'eliminated':
      return 'Not Qualified';
    default:
      return 'Pending';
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
} {
  const { round1, round2, round3 } = rounds;
  const roundsCleared =
    (round1 === 'qualified' ? 1 : 0) +
    (round2 === 'qualified' ? 1 : 0) +
    (round3 === 'qualified' ? 1 : 0);

  const isEliminated =
    round1 === 'eliminated' || round2 === 'eliminated' || round3 === 'eliminated';

  let stageScore = 1;
  let stageLabel = 'Round 1 Pending';

  if (round3 === 'qualified') {
    stageScore = 6;
    stageLabel = 'Grand Finale Qualified · 3/3';
  } else if (round2 === 'qualified' && round3 === 'pending') {
    stageScore = 5;
    stageLabel = 'In Round 3 · Grand Finale';
  } else if (round2 === 'qualified' && round3 === 'eliminated') {
    stageScore = 4;
    stageLabel = 'Completed Round 2';
  } else if (round1 === 'qualified' && round2 === 'pending') {
    stageScore = 3;
    stageLabel = 'In Round 2 · Hack-the-logo';
  } else if (round1 === 'qualified' && round2 === 'eliminated') {
    stageScore = 2;
    stageLabel = 'Completed Round 1';
  } else if (round1 === 'eliminated') {
    stageScore = 0;
    stageLabel = 'Did Not Advance · R1';
  }

  return {
    roundsCleared,
    stageScore,
    stageLabel,
    shortStatus: `${roundsCleared}/3 Rounds`,
    isEliminated,
    progressPercent: Math.round((roundsCleared / 3) * 100),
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

/**
 * Sorts leaderboard entries by three-round qualifier progression:
 * roundsCleared descending, then stageScore descending (active before eliminated),
 * then alphabetically by teamName. Uses standard competition ranking on ties.
 */
export function rankLeaderboard(entries: LeaderboardEntry[]): RankedLeaderboardEntry[] {
  if (entries.length === 0) return [];

  const enriched = entries.map((entry) => {
    const round1 = decodeRoundStatus(entry.innovationScore);
    const round2 = decodeRoundStatus(entry.architectureScore);
    const round3 = decodeRoundStatus(entry.executionScore);
    const summary = computeQualifierSummary({ round1, round2, round3 });
    return {
      entry,
      round1,
      round2,
      round3,
      summary,
    };
  });

  enriched.sort((a, b) => {
    if (b.summary.roundsCleared !== a.summary.roundsCleared) {
      return b.summary.roundsCleared - a.summary.roundsCleared;
    }
    if (b.summary.stageScore !== a.summary.stageScore) {
      return b.summary.stageScore - a.summary.stageScore;
    }
    return a.entry.teamName.localeCompare(b.entry.teamName);
  });

  return enriched.map((item, idx) => {
    let rank = idx + 1;
    if (
      idx > 0 &&
      enriched[idx - 1].summary.roundsCleared === item.summary.roundsCleared &&
      enriched[idx - 1].summary.stageScore === item.summary.stageScore
    ) {
      rank =
        enriched.findIndex(
          (candidate) =>
            candidate.summary.roundsCleared === item.summary.roundsCleared &&
            candidate.summary.stageScore === item.summary.stageScore
        ) + 1;
    }

    const basePoints = item.summary.roundsCleared;

    return {
      ...item.entry,
      rank,
      basePoints,
      percentOfLeader: item.summary.progressPercent,
      round1: item.round1,
      round2: item.round2,
      round3: item.round3,
      roundsCleared: item.summary.roundsCleared,
      stageScore: item.summary.stageScore,
      stageLabel: item.summary.stageLabel,
      shortStatus: item.summary.shortStatus,
      isEliminated: item.summary.isEliminated,
      progressPercent: item.summary.progressPercent,
    };
  });
}

export function formatScore(score: number): string {
  if (!Number.isFinite(score)) return '0';
  return Number.isInteger(score) ? score.toLocaleString('en-US') : score.toFixed(1);
}

export function formatQualifierCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 / 3 Rounds';
  if (value > 3) return '3 / 3 Rounds';
  return `${Math.round(value)} / 3 Rounds`;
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
