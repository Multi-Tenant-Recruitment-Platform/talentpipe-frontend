import type { ScorecardCriterionRequest, ScorecardSummary } from '../api/types';

/** The fewest and the most criteria a scorecard may have (the server checks the same). */
export const MIN_CRITERIA = 1;
export const MAX_CRITERIA = 20;
/** Every criterion is scored out of this. */
export const SCORE_OUT_OF = 10;
export const NAME_MAX = 80;
export const GUIDANCE_MAX = 300;

/**
 * What a recruiter is told when a candidate can't move into an interview
 * round because it has no scorecard. The server sends the same sentence; this
 * copy is only for when its message is missing.
 */
export const SCORECARD_REQUIRED_MESSAGE =
  'The scorecard for this interview has not been defined yet; please define it before advancing candidates to the interview stage.';

/** One row of the scorecard editor, as typed. */
export interface CriterionDraft {
  name: string;
  guidance?: string;
}

export const EMPTY_CRITERION: CriterionDraft = { name: '', guidance: '' };

/** How two names are compared: spaces around them and case don't make them different. */
export function criterionKey(name: string | null | undefined): string {
  return (name ?? '').trim().toLowerCase();
}

/**
 * The rows whose name repeats an earlier one, so the editor marks exactly the
 * repeats. Blank names are never repeats: they are missing, which is a
 * different message.
 */
export function repeatedNameIndexes(drafts: readonly (CriterionDraft | null | undefined)[]): number[] {
  const seen = new Set<string>();
  const repeats: number[] = [];
  drafts.forEach((draft, index) => {
    const key = criterionKey(draft?.name);
    if (!key) return;
    if (seen.has(key)) repeats.push(index);
    else seen.add(key);
  });
  return repeats;
}

/** The editor's rows as the server takes them: trimmed, blank guidance left out, in the order shown. */
export function toCriteriaRequest(drafts: readonly CriterionDraft[]): ScorecardCriterionRequest[] {
  return drafts.map((draft) => {
    const guidance = draft.guidance?.trim();
    return { name: draft.name.trim(), ...(guidance ? { guidance } : {}) };
  });
}

/** What the job page says about an interview round's scorecard. */
export function scorecardStatus(summary: Pick<ScorecardSummary, 'defined'>): 'Defined' | 'Missing' {
  return summary.defined ? 'Defined' : 'Missing';
}

/** "3 criteria", "1 criterion". */
export function criteriaLabel(count: number): string {
  return `${count} ${count === 1 ? 'criterion' : 'criteria'}`;
}
