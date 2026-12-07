export const SUGGESTION_COOLDOWN_MS = 30_000;

export interface SpamCheckInput {
  honeypot: string;
  lastSubmittedAtMs: number | null;
  nowMs?: number;
  cooldownMs?: number;
}

export interface SpamCheckResult {
  allowed: boolean;
  reason: 'ok' | 'honeypot' | 'cooldown';
  retryAfterSeconds: number;
}

export function evaluateSuggestionSpamGuard(input: SpamCheckInput): SpamCheckResult {
  if (input.honeypot.trim().length > 0) {
    return { allowed: false, reason: 'honeypot', retryAfterSeconds: 0 };
  }
  const now = input.nowMs ?? Date.now();
  const cooldown = input.cooldownMs ?? SUGGESTION_COOLDOWN_MS;
  if (input.lastSubmittedAtMs !== null) {
    const elapsed = now - input.lastSubmittedAtMs;
    if (elapsed >= 0 && elapsed < cooldown) {
      return {
        allowed: false,
        reason: 'cooldown',
        retryAfterSeconds: Math.ceil((cooldown - elapsed) / 1000),
      };
    }
  }
  return { allowed: true, reason: 'ok', retryAfterSeconds: 0 };
}
