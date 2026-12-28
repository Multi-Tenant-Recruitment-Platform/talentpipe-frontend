import { api } from './client';
import type { ApplicantReview, PipelineBoard, Scorecard, ScorecardCriterionRequest, ScorecardSummary } from './types';

/**
 * A vacancy's live pipeline board, moving candidates across it, and the
 * interview scorecards a move into an interview round needs.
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

  /**
   * Moves an applicant to another stage and answers with their application as
   * it now stands (not a board card). `version` is the one on the board: if
   * someone else changed the application since, the server refuses with 409. A
   * move into an interview round with no scorecard is refused with 422
   * `SCORECARD_REQUIRED`.
   *
   * <p>A move to the Onboard stage marks them hired. Moving a hired applicant
   * back is refused with 422 unless `undoHire` says it is meant.</p>
   */
  async move(
    applicationId: string,
    stageId: string,
    version: number,
    options: { undoHire?: boolean } = {},
  ): Promise<ApplicantReview> {
    const { data } = await api.patch<ApplicantReview>(`/applications/${encodeURIComponent(applicationId)}/stage`, {
      stageId,
      version,
      ...(options.undoHire ? { undoHire: true } : {}),
    });
    return data;
  },

  /** Every interview round of the vacancy, in pipeline order. Other stages are left out. */
  async scorecards(jobId: string, signal?: AbortSignal): Promise<ScorecardSummary[]> {
    const { data } = await api.get<ScorecardSummary[]>(`/jobs/${encodeURIComponent(jobId)}/scorecards`, { signal });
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
