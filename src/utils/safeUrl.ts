/**
 * Allowlists http/https URLs for external anchor links, neutralizing
 * javascript:, data:, or vbscript: payloads if unexpected data arrives.
 */
export function safeExternalUrl(raw?: string | null): string | undefined {
  if (!raw) {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
    return undefined;
  } catch {
    return undefined;
  }
}
