import { api } from './client';
import type { PipelineBoard } from './types';

/**
 * A vacancy's live pipeline board. The board only shows where candidates are:
 * the server moves them. Its interview rounds' scorecards are read and saved
 * through `scorecardsApi`.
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
};
