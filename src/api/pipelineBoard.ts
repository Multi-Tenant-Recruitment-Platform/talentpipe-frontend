import { api } from './client';
import type { PipelineBoard, Scorecard, ScorecardCriterionRequest } from './types';

/**
 * A vacancy's live pipeline board, and the scorecards of its interview rounds.
 * The board only shows where candidates are: the server moves them.
 *
 * <p>Tenant scope is never sent: the backend derives it from the access token.
 * A vacancy the caller may not see answers 404.</p>
 */
export const pipelineBoardApi = {
  /** The vacancy's stages in order, with its applicants on them. */
  async board(jobId: string, options: { includeInactive?: boolean } = {}, signal?: AbortSignal): Promise<PipelineBoard> {
    const { data } = await api.get<PipelineBoard>(`/jobs/${encodeURIComponent(jobId)}/board`, {
      params: options.includeInactive ? { includeInactive: true } : undefined,
      signal,
    });
    return data;
  },

  /** One interview round's scorecard. */
  async scorecard(jobId: string, stageId: string, signal?: AbortSignal): Promise<Scorecard> {
    const { data } = await api.get<Scorecard>(
      `/jobs/${encodeURIComponent(jobId)}/stages/${encodeURIComponent(stageId)}/scorecard`,
      { signal },
    );
    return data;
  },

  /** Replaces one interview round's scorecard. */
  async saveScorecard(jobId: string, stageId: string, criteria: ScorecardCriterionRequest[]): Promise<Scorecard> {
    const { data } = await api.put<Scorecard>(
      `/jobs/${encodeURIComponent(jobId)}/stages/${encodeURIComponent(stageId)}/scorecard`,
      { criteria },
    );
    return data;
  },
};
