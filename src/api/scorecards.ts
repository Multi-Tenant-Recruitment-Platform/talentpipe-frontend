import { api } from './client';
import type { Scorecard, ScorecardCriterionRequest, ScorecardSummary } from './types';

const base = (jobId: string) => `/jobs/${encodeURIComponent(jobId)}`;
const one = (jobId: string, stageId: string) =>
  `${base(jobId)}/stages/${encodeURIComponent(stageId)}/scorecard`;

/**
 * The scorecards of a vacancy's interview rounds (S8-FS1.1). Nobody can be
 * moved into an interview round until its scorecard is defined; the server
 * refuses such a move with `SCORECARD_REQUIRED`.
 *
 * <p>Tenant scope is never sent: the backend derives it from the access token.
 * A vacancy the caller may not see, another company's included, answers 404.
 * Saving needs `jobs.manage` or `interviews.schedule` on the server.</p>
 */
export const scorecardsApi = {
  /** Each interview round of the vacancy in pipeline order, and whether its scorecard is defined. */
  async list(jobId: string, signal?: AbortSignal): Promise<ScorecardSummary[]> {
    const { data } = await api.get<ScorecardSummary[]>(`${base(jobId)}/scorecards`, { signal });
    return data;
  },

  /** One interview round's scorecard; `criteria` is empty while none is defined. */
  async get(jobId: string, stageId: string, signal?: AbortSignal): Promise<Scorecard> {
    const { data } = await api.get<Scorecard>(one(jobId, stageId), { signal });
    return data;
  },

  /** Replaces one interview round's scorecard with these criteria, in this order. */
  async save(jobId: string, stageId: string, criteria: ScorecardCriterionRequest[]): Promise<Scorecard> {
    const { data } = await api.put<Scorecard>(one(jobId, stageId), { criteria });
    return data;
  },
};
