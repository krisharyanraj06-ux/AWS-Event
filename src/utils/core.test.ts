import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDynamicRoundSummary,
  computeMoveRankOverride,
  computeQualifierSummary,
  computeTotalScore,
  computeTrend,
  decodeRoundStatus,
  DEFAULT_COMPETITION_ROUNDS,
  encodeRoundStatus,
  formatOrdinal,
  formatQualifierCount,
  formatScore,
  rankLeaderboard,
} from './ranking';
import { calculateCountdown, padTwo } from './countdown';
import {
  normalizeSuggestionStatus,
  parseHighlight,
  serializeHighlight,
  validateAdminSlotEmail,
  validateAnnouncementInput,
  validatePublicTeamRegistration,
  validateServiceInput,
  validateSuggestionInput,
  validateTeamInput,
} from './validation';
import { isSafeAssetOrExternalUrl, sanitizeUrl } from './url';
import { buildFeedbackCsv, buildSuggestionsCsv, escapeCsvCell } from './csv';
import {
  computeFeedbackStats,
  FEEDBACK_LIMITS,
  isEncodedFeedbackMessage,
  parseFeedbackFromSuggestion,
  serializeFeedbackToSuggestionMessage,
  validateFeedbackInput,
} from './feedback';
import { evaluateSuggestionSpamGuard } from './spamGuard';
import type { EventFeedback, LeaderboardEntry, Suggestion } from '../types';

function makeEntry(overrides: Partial<LeaderboardEntry>): LeaderboardEntry {
  return {
    id: 't1',
    teamId: 't1',
    teamCode: 'SBG-101',
    teamName: 'Alpha Cloud',
    track: 'Serverless',
    members: ['A', 'B'],
    innovationScore: 2,
    architectureScore: 2,
    executionScore: 0,
    bonusPoints: 0,
    totalScore: 4,
    lastDelta: 0,
    trend: 'steady',
    published: true,
    ...overrides,
  };
}

test('computeTotalScore sums clamped rubric metrics accurately', () => {
  assert.equal(
    computeTotalScore({
      innovationScore: 92,
      architectureScore: 88.5,
      executionScore: 95,
      bonusPoints: 25,
    }),
    300.5
  );
  assert.equal(
    computeTotalScore({
      innovationScore: -10,
      architectureScore: 5000,
      executionScore: Number.NaN,
      bonusPoints: 9999,
    }),
    3000
  );
});

test('computeTrend identifies positive, negative, and steady deltas', () => {
  assert.deepEqual(computeTrend(200, 225), { delta: 25, trend: 'up' });
  assert.deepEqual(computeTrend(200, 180), { delta: -20, trend: 'down' });
  assert.deepEqual(computeTrend(200, 200), { delta: 0, trend: 'steady' });
});

test('round qualifier encoding/decoding supports pending, eliminated, qualified, and legacy scores', () => {
  assert.equal(encodeRoundStatus('pending'), 0);
  assert.equal(encodeRoundStatus('eliminated'), 1);
  assert.equal(encodeRoundStatus('qualified'), 2);
  assert.equal(decodeRoundStatus(0), 'pending');
  assert.equal(decodeRoundStatus(1), 'eliminated');
  assert.equal(decodeRoundStatus(2), 'qualified');
  assert.equal(decodeRoundStatus(95), 'qualified');
  assert.equal(formatQualifierCount(0), '0 / 3 Rounds');
  assert.equal(formatQualifierCount(2), '2 / 3 Rounds');
  assert.equal(formatQualifierCount(3), '3 / 3 Rounds');
  assert.equal(formatQualifierCount(324), '3 / 3 Rounds');
});

test('computeQualifierSummary calculates roundsCleared, stageLabel, and progressPercent', () => {
  const champ = computeQualifierSummary({
    round1: 'qualified',
    round2: 'qualified',
    round3: 'qualified',
  });
  assert.equal(champ.roundsCleared, 3);
  assert.equal(champ.progressPercent, 100);
  assert.equal(champ.isEliminated, false);

  const elimR2 = computeQualifierSummary({
    round1: 'qualified',
    round2: 'eliminated',
    round3: 'pending',
  });
  assert.equal(elimR2.roundsCleared, 1);
  assert.equal(elimR2.progressPercent, 33);
  assert.equal(elimR2.isEliminated, true);
});

test('rankLeaderboard sorts by three-round qualifier progression and ranks ties equally', () => {
  const entries = [
    makeEntry({
      id: 'd',
      teamId: 'd',
      teamName: 'Delta',
      innovationScore: 1,
      architectureScore: 0,
      executionScore: 0,
    }),
    makeEntry({
      id: 'c',
      teamId: 'c',
      teamName: 'Gamma',
      innovationScore: 2,
      architectureScore: 2,
      executionScore: 0,
    }),
    makeEntry({
      id: 'b',
      teamId: 'b',
      teamName: 'Beta',
      innovationScore: 2,
      architectureScore: 2,
      executionScore: 2,
    }),
    makeEntry({
      id: 'a',
      teamId: 'a',
      teamName: 'Alpha',
      innovationScore: 2,
      architectureScore: 2,
      executionScore: 2,
    }),
    makeEntry({
      id: 'e',
      teamId: 'e',
      teamName: 'Epsilon',
      innovationScore: 2,
      architectureScore: 1,
      executionScore: 0,
    }),
  ];

  const ranked = rankLeaderboard(entries);
  assert.equal(ranked[0].teamName, 'Alpha');
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[0].roundsCleared, 3);
  assert.equal(ranked[1].teamName, 'Beta');
  assert.equal(ranked[1].rank, 1);
  assert.equal(ranked[2].teamName, 'Gamma');
  assert.equal(ranked[2].rank, 3);
  assert.equal(ranked[2].roundsCleared, 2);
  assert.equal(ranked[3].teamName, 'Epsilon');
  assert.equal(ranked[3].rank, 4);
  assert.equal(ranked[4].teamName, 'Delta');
  assert.equal(ranked[4].rank, 5);
  assert.equal(ranked[4].progressPercent, 0);
});

test('formatOrdinal and formatScore handle edge cases', () => {
  assert.equal(formatOrdinal(1), '1st');
  assert.equal(formatOrdinal(2), '2nd');
  assert.equal(formatOrdinal(3), '3rd');
  assert.equal(formatOrdinal(4), '4th');
  assert.equal(formatOrdinal(11), '11th');
  assert.equal(formatOrdinal(12), '12th');
  assert.equal(formatOrdinal(13), '13th');
  assert.equal(formatOrdinal(21), '21st');
  assert.equal(formatScore(1250), '1,250');
  assert.equal(formatScore(284.5), '284.5');
});

test('calculateCountdown breaks down future timestamps and flags expired ones', () => {
  const now = Date.UTC(2026, 11, 7, 12, 0, 0);
  const target = new Date(now + (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000).toISOString();
  const res = calculateCountdown(target, now);
  assert.equal(res.isValid, true);
  assert.equal(res.isExpired, false);
  assert.equal(res.days, 2);
  assert.equal(res.hours, 3);
  assert.equal(res.minutes, 4);
  assert.equal(res.seconds, 5);
  assert.equal(padTwo(res.seconds), '05');

  const past = calculateCountdown(new Date(now - 5000).toISOString(), now);
  assert.equal(past.isExpired, true);
  assert.equal(past.isValid, true);
  assert.equal(calculateCountdown('not-a-date', now).isValid, false);
});

test('URL sanitizer allows https and local /assets paths but blocks dangerous protocols', () => {
  assert.equal(isSafeAssetOrExternalUrl('https://github.com/aws-sbg'), true);
  assert.equal(isSafeAssetOrExternalUrl('/assets/aistudio/AWS_logo_2116df6f.jpg'), true);
  assert.equal(isSafeAssetOrExternalUrl(''), true);
  assert.equal(isSafeAssetOrExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAssetOrExternalUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeAssetOrExternalUrl('http://insecure.example.com'), false);
  assert.equal(isSafeAssetOrExternalUrl('/assets/../../etc/passwd'), false);
  assert.equal(sanitizeUrl('javascript:void(0)'), '');
});

test('CSV export escapes quotes, commas, and neutralizes formula injection', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('+cmd|calc'), "'+cmd|calc");
  assert.equal(escapeCsvCell('Hello, "world"'), '"Hello, ""world"""');

  const sample: Suggestion[] = [
    {
      id: 'sug_1',
      name: '',
      teamName: 'Cloud Nine',
      category: 'Workshops & Sessions',
      message: '=1+1 Great workshop, loved it!',
      status: 'new',
      adminNotes: '',
      createdAt: new Date('2026-12-07T15:00:00.000Z'),
    },
  ];
  const csv = buildSuggestionsCsv(sample);
  assert.ok(csv.includes('Anonymous'));
  assert.ok(csv.includes('"\'=1+1 Great workshop, loved it!"'));
});

test('spam guard blocks honeypot bots and enforces submission cooldown', () => {
  const bot = evaluateSuggestionSpamGuard({
    honeypot: 'http://spam.link',
    lastSubmittedAtMs: null,
  });
  assert.equal(bot.allowed, false);
  assert.equal(bot.reason, 'honeypot');

  const now = 100_000;
  const rapid = evaluateSuggestionSpamGuard({
    honeypot: '',
    lastSubmittedAtMs: now - 10_000,
    nowMs: now,
    cooldownMs: 30_000,
  });
  assert.equal(rapid.allowed, false);
  assert.equal(rapid.reason, 'cooldown');
  assert.equal(rapid.retryAfterSeconds, 20);

  const ok = evaluateSuggestionSpamGuard({
    honeypot: '',
    lastSubmittedAtMs: now - 35_000,
    nowMs: now,
    cooldownMs: 30_000,
  });
  assert.equal(ok.allowed, true);
});

test('validation helpers reject invalid payloads and pass valid inputs', () => {
  const badSuggestion = validateSuggestionInput({
    name: '',
    teamName: '',
    category: 'InvalidCat',
    message: 'short',
  });
  assert.ok(badSuggestion.category);
  assert.ok(badSuggestion.message);

  const goodSuggestion = validateSuggestionInput({
    name: 'Aarav',
    teamName: 'SBG-101',
    category: 'Event Experience',
    message: 'More power strips near Row C would be awesome!',
  });
  assert.deepEqual(goodSuggestion, {});

  const badTeam = validateTeamInput({
    teamCode: 'bad code!',
    name: 'X',
    track: 'Serverless',
    leaderName: 'A',
    members: [],
    projectTitle: '',
    description: '',
    logoUrl: 'javascript:alert(1)',
  });
  assert.ok(badTeam.teamCode);
  assert.ok(badTeam.name);
  assert.ok(badTeam.members);
  assert.ok(badTeam.logoUrl);

  const badService = validateServiceInput({
    title: 'A',
    category: 'Unknown',
    description: 'hi',
    schedule: '',
    location: '',
    imageUrl: 'http://bad.test/a.png',
  });
  assert.ok(badService.title);
  assert.ok(badService.category);
  assert.ok(badService.description);
  assert.ok(badService.imageUrl);

  const badAnn = validateAnnouncementInput({
    title: '!',
    body: 'no',
    category: 'Bad',
  });
  assert.ok(badAnn.title);
  assert.ok(badAnn.body);
  assert.ok(badAnn.category);
});

test('highlight serializer round-trips cleanly and escapes inner delimiters', () => {
  const serialized = serializeHighlight({
    metric: '36 hrs',
    label: 'Build Sprint',
    detail: 'Cloud || Serverless prototyping',
  });
  const parsed = parseHighlight(serialized);
  assert.equal(parsed.metric, '36 hrs');
  assert.equal(parsed.label, 'Build Sprint');
  assert.equal(parsed.detail, 'Cloud / Serverless prototyping');
});

test('validateFeedbackInput enforces required star ratings and text lengths', () => {
  const missing = validateFeedbackInput({
    overallRating: 0,
    organizationRating: 6,
    learningRating: 2.5,
    likedMost: 'ok',
    shouldImprove: '   ',
    additionalSuggestions: 'x'.repeat(FEEDBACK_LIMITS.additionalSuggestionsMax + 1),
    isAnonymous: false,
    name: 'A'.repeat(FEEDBACK_LIMITS.nameMax + 1),
    teamName: 'B'.repeat(FEEDBACK_LIMITS.teamNameMax + 1),
  });
  assert.ok(missing.overallRating);
  assert.ok(missing.organizationRating);
  assert.ok(missing.learningRating);
  assert.ok(missing.likedMost);
  assert.ok(missing.shouldImprove);
  assert.ok(missing.additionalSuggestions);
  assert.ok(missing.name);
  assert.ok(missing.teamName);

  const validAnonymous = validateFeedbackInput({
    overallRating: 5,
    organizationRating: 4,
    learningRating: 5,
    likedMost: 'Fast-paced Web Command grand finale and mentor reviews.',
    shouldImprove: 'Extend Wi-Fi bandwidth near the back auditorium rows.',
    additionalSuggestions: '',
    isAnonymous: true,
    name: 'Ignored when anonymous'.repeat(10),
    teamName: 'Ignored team'.repeat(20),
  });
  assert.deepEqual(validAnonymous, {});
});

test('feedback suggestion-table serialization round-trips and respects 1500 char ceiling', () => {
  const serialized = serializeFeedbackToSuggestionMessage({
    overallRating: 5,
    organizationRating: 4,
    learningRating: 5,
    likedMost: 'Great mentors\nLoved Prompt-post round!',
    shouldImprove: 'Slightly longer break between Day 1 rounds.',
    additionalSuggestions: 'More AWS hands-on credits next year.',
    isAnonymous: true,
  });

  assert.equal(isEncodedFeedbackMessage(serialized), true);
  assert.ok(serialized.length >= 10 && serialized.length <= 1500);

  const parsed = parseFeedbackFromSuggestion({
    id: 'fb-1',
    name: 'Should Be Stripped',
    teamName: 'Hidden Team',
    category: 'Event Experience',
    message: serialized,
    status: 'new',
    adminNotes: 'Reviewed by lead',
    createdAt: new Date('2026-12-07T16:00:00.000Z'),
  });

  assert.ok(parsed);
  assert.equal(parsed.overallRating, 5);
  assert.equal(parsed.organizationRating, 4);
  assert.equal(parsed.learningRating, 5);
  assert.equal(parsed.likedMost, 'Great mentors\nLoved Prompt-post round!');
  assert.equal(parsed.shouldImprove, 'Slightly longer break between Day 1 rounds.');
  assert.equal(parsed.additionalSuggestions, 'More AWS hands-on credits next year.');
  assert.equal(parsed.isAnonymous, true);
  assert.equal(parsed.name, '');
  assert.equal(parsed.teamName, '');
  assert.equal(parsed.source, 'suggestions');

  const maxSized = serializeFeedbackToSuggestionMessage({
    overallRating: 3,
    organizationRating: 3,
    learningRating: 3,
    likedMost: 'A"\\'.repeat(200),
    shouldImprove: 'B"\\'.repeat(200),
    additionalSuggestions: 'C"\\'.repeat(200),
    isAnonymous: false,
  });
  assert.ok(maxSized.length <= 1500);
  assert.equal(
    parseFeedbackFromSuggestion({
      id: 'reg-1',
      name: 'Priya',
      teamName: 'Cloud',
      category: 'Other',
      message: 'Regular suggestion without feedback tag.',
      status: 'new',
      adminNotes: '',
    }),
    null
  );
});

test('computeFeedbackStats and buildFeedbackCsv calculate averages and sanitize formulas', () => {
  const empty = computeFeedbackStats([]);
  assert.equal(empty.total, 0);
  assert.equal(empty.avgOverall, null);

  const entries: EventFeedback[] = [
    {
      id: 'f1',
      overallRating: 5,
      organizationRating: 4,
      learningRating: 5,
      likedMost: '=HYPERLINK("bad") Loved the rounds',
      shouldImprove: 'More seating near outlets',
      additionalSuggestions: 'Host PromptPixel 3.0',
      isAnonymous: true,
      name: '',
      teamName: '',
      status: 'new',
      adminNotes: '',
      source: 'feedback',
      createdAt: new Date('2026-12-07T12:00:00.000Z'),
    },
    {
      id: 'f2',
      overallRating: 4,
      organizationRating: 5,
      learningRating: 4,
      likedMost: 'Great keynote and demos',
      shouldImprove: 'Clearer signage for labs',
      additionalSuggestions: '',
      isAnonymous: false,
      name: 'Riya Sharma',
      teamName: 'Nimbus Pulse',
      status: 'reviewed',
      adminNotes: 'Noted for next year',
      source: 'suggestions',
      createdAt: new Date('2026-12-07T13:00:00.000Z'),
    },
  ];

  const stats = computeFeedbackStats(entries);
  assert.equal(stats.total, 2);
  assert.equal(stats.newCount, 1);
  assert.equal(stats.reviewedCount, 1);
  assert.equal(stats.anonymousCount, 1);
  assert.equal(stats.avgOverall, 4.5);
  assert.equal(stats.avgOrganization, 4.5);
  assert.equal(stats.avgLearning, 4.5);
  assert.equal(stats.distribution[5], 1);
  assert.equal(stats.distribution[4], 1);

  const csv = buildFeedbackCsv(entries);
  assert.ok(csv.includes('Anonymous'));
  assert.ok(csv.includes('Riya Sharma'));
  assert.ok(csv.includes('"\'=HYPERLINK(""bad"") Loved the rounds"'));
});

test('in_progress and finalist round encodings remain backwards-compatible with legacy scores', () => {
  assert.equal(encodeRoundStatus('in_progress'), 3);
  assert.equal(encodeRoundStatus('finalist'), 4);
  assert.equal(decodeRoundStatus(3), 'in_progress');
  assert.equal(decodeRoundStatus(4), 'finalist');
  assert.equal(decodeRoundStatus(5), 'qualified');
  assert.equal(decodeRoundStatus(100), 'qualified');
});

test('rankLeaderboard preserves manual ranking overrides even when automatic scores change', () => {
  const entries = [
    makeEntry({
      id: 'a',
      teamId: 'a',
      teamName: 'Alpha',
      innovationScore: 2,
      architectureScore: 2,
      executionScore: 2,
      numericScore: 300,
    }),
    makeEntry({
      id: 'b',
      teamId: 'b',
      teamName: 'Beta',
      innovationScore: 2,
      architectureScore: 2,
      executionScore: 2,
      numericScore: 280,
    }),
    makeEntry({
      id: 'c',
      teamId: 'c',
      teamName: 'Gamma',
      innovationScore: 2,
      architectureScore: 0,
      executionScore: 0,
      numericScore: 110,
      manualOverride: true,
      manualRank: 1,
      overrideReason: 'Judges wildcard tie-breaker',
    }),
  ];

  const ranked = rankLeaderboard(entries);
  assert.equal(ranked[0].teamName, 'Gamma');
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[0].autoRank, 3);
  assert.equal(ranked[0].isManualOverride, true);
  assert.equal(ranked[1].teamName, 'Alpha');
  assert.equal(ranked[1].rank, 2);
  assert.equal(ranked[2].teamName, 'Beta');
  assert.equal(ranked[2].rank, 3);

  // Boost Beta's automatic score above Alpha: Alpha & Beta reorder automatically,
  // while Gamma stays locked at #1 because manualOverride is active!
  entries[1].numericScore = 350;
  const reranked = rankLeaderboard(entries);
  assert.equal(reranked[0].teamName, 'Gamma');
  assert.equal(reranked[0].rank, 1);
  assert.equal(reranked[1].teamName, 'Beta');
  assert.equal(reranked[1].rank, 2);
  assert.equal(reranked[2].teamName, 'Alpha');
  assert.equal(reranked[2].rank, 3);
});

test('computeMoveRankOverride plans up/down moves and swaps adjacent pinned teams', () => {
  const ranked = rankLeaderboard([
    makeEntry({ id: 'a', teamId: 'a', teamName: 'Alpha', numericScore: 300, manualOverride: true, manualRank: 1 }),
    makeEntry({ id: 'b', teamId: 'b', teamName: 'Beta', numericScore: 200, manualOverride: true, manualRank: 2 }),
    makeEntry({ id: 'c', teamId: 'c', teamName: 'Gamma', numericScore: 100 }),
  ]);

  assert.equal(computeMoveRankOverride(ranked, 'a', 'up'), null);
  assert.equal(computeMoveRankOverride(ranked, 'c', 'down'), null);

  const swapPlan = computeMoveRankOverride(ranked, 'b', 'up');
  assert.ok(swapPlan);
  assert.equal(swapPlan.previousRank, 2);
  assert.equal(swapPlan.newRank, 1);
  assert.equal(swapPlan.displacedTeamId, 'a');
  assert.equal(swapPlan.displacedNewRank, 2);

  const simplePlan = computeMoveRankOverride(ranked, 'c', 'up');
  assert.ok(simplePlan);
  assert.equal(simplePlan.newRank, 2);
  assert.equal(simplePlan.displacedTeamId, 'b');
  assert.equal(simplePlan.displacedNewRank, 3);
});

test('computeDynamicRoundSummary supports 4+ custom competition rounds', () => {
  const fourRounds = [
    ...DEFAULT_COMPETITION_ROUNDS.map((r) => ({ ...r, isFinale: false })),
    {
      id: 'r4',
      roundNumber: 4,
      name: 'Live Pitch Off',
      dayLabel: 'Day 2 · Finale',
      description: 'Final stage pitch.',
      status: 'active' as const,
      isFinale: true,
    },
  ];

  const summary = computeDynamicRoundSummary(
    fourRounds,
    { 1: 'qualified', 2: 'qualified', 3: 'qualified', 4: 'in_progress' },
    { round1: 'qualified', round2: 'qualified', round3: 'qualified' }
  );
  assert.equal(summary.totalRoundsCount, 4);
  assert.equal(summary.roundsCleared, 3);
  assert.equal(summary.currentRoundNumber, 4);
  assert.equal(summary.liveStatus, 'in_progress');
  assert.equal(summary.shortStatus, '3/4 Rounds');
  assert.equal(summary.progressPercent, 75);
});

test('public team registration, 3-admin slot cap, and suggestion status normalization validate correctly', () => {
  const badReg = validatePublicTeamRegistration({
    teamCode: 'ok_1',
    name: 'Cloud Crew',
    track: 'Serverless',
    leaderName: 'Aditi',
    contactEmail: 'not-an-email',
    members: ['Aditi'],
    projectTitle: 'AlertHub',
    description: 'Fast routing',
  });
  assert.ok(badReg.contactEmail);

  const goodReg = validatePublicTeamRegistration({
    teamCode: 'PP-201',
    name: 'Cloud Crew',
    track: 'Serverless',
    leaderName: 'Aditi',
    contactEmail: 'aditi@example.com',
    institution: 'Amity University Patna',
    members: ['Aditi', 'Rohan'],
    projectTitle: 'AlertHub',
    description: 'Fast routing',
  });
  assert.deepEqual(goodReg, {});

  assert.ok(validateAdminSlotEmail(4, 'fourth@example.com'));
  assert.ok(validateAdminSlotEmail(0, 'zero@example.com'));
  assert.ok(validateAdminSlotEmail(2, 'bad-email'));
  assert.equal(validateAdminSlotEmail(2, 'admin2@example.com'), null);

  assert.equal(normalizeSuggestionStatus('new'), 'pending');
  assert.equal(normalizeSuggestionStatus('pending'), 'pending');
  assert.equal(normalizeSuggestionStatus('reviewed'), 'reviewed');
  assert.equal(normalizeSuggestionStatus('implemented'), 'implemented');
  assert.equal(normalizeSuggestionStatus('archived'), 'archived');
});

