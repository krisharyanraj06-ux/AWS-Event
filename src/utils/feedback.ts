import type { EventFeedback, Suggestion } from '../types';
import type { ValidationErrors } from './validation';

export const FEEDBACK_LIMITS = {
  ratingMin: 1,
  ratingMax: 5,
  nameMax: 100,
  teamNameMax: 100,
  textMin: 5,
  likedMostMax: 400,
  shouldImproveMax: 400,
  additionalSuggestionsMax: 400,
  adminNotesMax: 500,
  fallbackMessageMax: 1500,
} as const;

export const RATING_LABELS: Record<number, string> = {
  1: 'Needs work',
  2: 'Fair',
  3: 'Good',
  4: 'Very good',
  5: 'Excellent',
};

export const FEEDBACK_MESSAGE_PREFIX = '[EVENT_FEEDBACK]';

export interface FeedbackFormInput {
  overallRating: number;
  organizationRating: number;
  learningRating: number;
  likedMost: string;
  shouldImprove: string;
  additionalSuggestions: string;
  isAnonymous: boolean;
  name: string;
  teamName: string;
}

export interface FeedbackStats {
  total: number;
  newCount: number;
  reviewedCount: number;
  archivedCount: number;
  anonymousCount: number;
  avgOverall: number | null;
  avgOrganization: number | null;
  avgLearning: number | null;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

function isValidRating(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value >= FEEDBACK_LIMITS.ratingMin &&
    value <= FEEDBACK_LIMITS.ratingMax
  );
}

export function clampRating(value: unknown): number {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num < FEEDBACK_LIMITS.ratingMin) return FEEDBACK_LIMITS.ratingMin;
  if (num > FEEDBACK_LIMITS.ratingMax) return FEEDBACK_LIMITS.ratingMax;
  return num;
}

export function getRatingLabel(rating: number): string {
  return RATING_LABELS[rating] ?? 'Select a rating';
}

export function validateFeedbackInput(input: FeedbackFormInput): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!isValidRating(input.overallRating)) {
    errors.overallRating = 'Please select an overall experience rating between 1 and 5 stars.';
  }
  if (!isValidRating(input.organizationRating)) {
    errors.organizationRating = 'Please select an event organization rating between 1 and 5 stars.';
  }
  if (!isValidRating(input.learningRating)) {
    errors.learningRating = 'Please select a learning experience rating between 1 and 5 stars.';
  }

  const likedMost = input.likedMost.trim();
  if (likedMost.length < FEEDBACK_LIMITS.textMin) {
    errors.likedMost = `Please share at least ${FEEDBACK_LIMITS.textMin} characters about what you liked most.`;
  } else if (likedMost.length > FEEDBACK_LIMITS.likedMostMax) {
    errors.likedMost = `Please keep this response within ${FEEDBACK_LIMITS.likedMostMax} characters.`;
  }

  const shouldImprove = input.shouldImprove.trim();
  if (shouldImprove.length < FEEDBACK_LIMITS.textMin) {
    errors.shouldImprove = `Please share at least ${FEEDBACK_LIMITS.textMin} characters on what we should improve.`;
  } else if (shouldImprove.length > FEEDBACK_LIMITS.shouldImproveMax) {
    errors.shouldImprove = `Please keep this response within ${FEEDBACK_LIMITS.shouldImproveMax} characters.`;
  }

  const additional = input.additionalSuggestions.trim();
  if (additional.length > FEEDBACK_LIMITS.additionalSuggestionsMax) {
    errors.additionalSuggestions = `Additional suggestions must be ${FEEDBACK_LIMITS.additionalSuggestionsMax} characters or fewer.`;
  }

  if (!input.isAnonymous) {
    if (input.name.trim().length > FEEDBACK_LIMITS.nameMax) {
      errors.name = `Name must be ${FEEDBACK_LIMITS.nameMax} characters or fewer.`;
    }
    if (input.teamName.trim().length > FEEDBACK_LIMITS.teamNameMax) {
      errors.teamName = `Team name must be ${FEEDBACK_LIMITS.teamNameMax} characters or fewer.`;
    }
  }

  return errors;
}

export function isEncodedFeedbackMessage(message: string): boolean {
  return message.trimStart().startsWith(FEEDBACK_MESSAGE_PREFIX);
}

/**
 * Serializes structured event feedback cleanly into a single message string
 * (<= 1500 chars) compatible with the existing public.suggestions table and RLS.
 */
export function serializeFeedbackToSuggestionMessage(input: {
  overallRating: number;
  organizationRating: number;
  learningRating: number;
  likedMost: string;
  shouldImprove: string;
  additionalSuggestions: string;
  isAnonymous: boolean;
}): string {
  const cleanLine = (val: string, max: number) =>
    val.replace(/\r\n/g, '\n').trim().slice(0, max);

  const payload = {
    v: 1,
    o: clampRating(input.overallRating),
    org: clampRating(input.organizationRating),
    l: clampRating(input.learningRating),
    anon: Boolean(input.isAnonymous),
    like: cleanLine(input.likedMost, FEEDBACK_LIMITS.likedMostMax),
    imp: cleanLine(input.shouldImprove, FEEDBACK_LIMITS.shouldImproveMax),
    add: cleanLine(input.additionalSuggestions, FEEDBACK_LIMITS.additionalSuggestionsMax),
  };

  let serialized = `${FEEDBACK_MESSAGE_PREFIX}\n${JSON.stringify(payload)}`;

  // Guarantee fit within public.suggestions check (char_length(message) between 10 and 1500)
  if (serialized.length > FEEDBACK_LIMITS.fallbackMessageMax) {
    const excess = serialized.length - FEEDBACK_LIMITS.fallbackMessageMax;
    if (payload.add.length >= excess) {
      payload.add = payload.add.slice(0, Math.max(0, payload.add.length - excess - 1));
    } else {
      payload.add = '';
      const stillOver =
        `${FEEDBACK_MESSAGE_PREFIX}\n${JSON.stringify(payload)}`.length -
        FEEDBACK_LIMITS.fallbackMessageMax;
      if (stillOver > 0) {
        const half = Math.ceil(stillOver / 2) + 2;
        payload.like = payload.like.slice(0, Math.max(5, payload.like.length - half));
        payload.imp = payload.imp.slice(0, Math.max(5, payload.imp.length - half));
      }
    }
    serialized = `${FEEDBACK_MESSAGE_PREFIX}\n${JSON.stringify(payload)}`;
  }

  return serialized.slice(0, FEEDBACK_LIMITS.fallbackMessageMax);
}

/**
 * Parses an [EVENT_FEEDBACK] row stored inside public.suggestions back into EventFeedback.
 * Returns null for regular non-feedback suggestion entries.
 */
export function parseFeedbackFromSuggestion(suggestion: Suggestion): EventFeedback | null {
  const trimmed = suggestion.message.trimStart();
  if (!trimmed.startsWith(FEEDBACK_MESSAGE_PREFIX)) {
    return null;
  }

  const rawJson = trimmed.slice(FEEDBACK_MESSAGE_PREFIX.length).trim();
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    const isAnonymous =
      typeof parsed.anon === 'boolean'
        ? parsed.anon
        : !suggestion.name.trim() && !suggestion.teamName.trim();

    return {
      id: suggestion.id,
      overallRating: clampRating(parsed.o),
      organizationRating: clampRating(parsed.org),
      learningRating: clampRating(parsed.l),
      likedMost: String(parsed.like ?? ''),
      shouldImprove: String(parsed.imp ?? ''),
      additionalSuggestions: String(parsed.add ?? ''),
      isAnonymous,
      name: isAnonymous ? '' : suggestion.name,
      teamName: isAnonymous ? '' : suggestion.teamName,
      status:
        suggestion.status === 'archived'
          ? 'archived'
          : suggestion.status === 'reviewed' || suggestion.status === 'implemented'
            ? 'reviewed'
            : 'new',
      adminNotes: suggestion.adminNotes,
      source: 'suggestions',
      createdAt: suggestion.createdAt ?? null,
      updatedAt: suggestion.updatedAt ?? null,
    };
  } catch {
    return null;
  }
}

export function computeFeedbackStats(items: EventFeedback[]): FeedbackStats {
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  if (items.length === 0) {
    return {
      total: 0,
      newCount: 0,
      reviewedCount: 0,
      archivedCount: 0,
      anonymousCount: 0,
      avgOverall: null,
      avgOrganization: null,
      avgLearning: null,
      distribution,
    };
  }

  let sumOverall = 0;
  let sumOrg = 0;
  let sumLearning = 0;
  let newCount = 0;
  let reviewedCount = 0;
  let archivedCount = 0;
  let anonymousCount = 0;

  for (const item of items) {
    const overall = clampRating(item.overallRating) as 1 | 2 | 3 | 4 | 5;
    sumOverall += overall;
    sumOrg += clampRating(item.organizationRating);
    sumLearning += clampRating(item.learningRating);
    distribution[overall] += 1;

    if (item.status === 'new') newCount += 1;
    else if (item.status === 'reviewed') reviewedCount += 1;
    else if (item.status === 'archived') archivedCount += 1;

    if (item.isAnonymous || (!item.name.trim() && !item.teamName.trim())) {
      anonymousCount += 1;
    }
  }

  const roundOne = (n: number) => Math.round((n / items.length) * 10) / 10;

  return {
    total: items.length,
    newCount,
    reviewedCount,
    archivedCount,
    anonymousCount,
    avgOverall: roundOne(sumOverall),
    avgOrganization: roundOne(sumOrg),
    avgLearning: roundOne(sumLearning),
    distribution,
  };
}
