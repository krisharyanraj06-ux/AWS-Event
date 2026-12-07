/**
 * Validates URLs before rendering in href/src or persisting to Firestore.
 * Blocks `javascript:`, `data:`, `vbscript:`, and unencrypted external `http:` URLs.
 */
export function isSafeAssetOrExternalUrl(raw: string): boolean {
  const value = raw.trim();
  if (value === '') return true;
  if (value.startsWith('/assets/')) {
    return !value.includes('..') && !value.includes('\\');
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  return isSafeAssetOrExternalUrl(trimmed) ? trimmed : '';
}
