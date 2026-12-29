import type { CvJobMatch } from '../api/types';

/** How many suggestions the vacancy page lists. */
export const MAX_SUGGESTIONS = 10;

/**
 * The people to suggest for a vacancy: in the talent pool and not applicants
 * already, in the server's order (closest first).
 */
export function talentPoolSuggestions(matches: readonly CvJobMatch[]): CvJobMatch[] {
  return matches.filter((match) => match.source === 'TALENT_POOL').slice(0, MAX_SUGGESTIONS);
}

/** A 0–1 similarity as the 0–100 score the rest of the workspace shows. */
export function matchPercent(similarity: number): number {
  return Math.max(0, Math.min(100, Math.round(similarity * 100)));
}
