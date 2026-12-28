import { api } from './client';
import type { CvJobMatchList } from './types';

/** The most matches the server returns at once. */
export const MAX_CV_MATCHES = 100;

/** How closely CVs match a vacancy, by meaning. */
export const matchingApi = {
  /**
   * The CVs closest to a published vacancy: its applicants and the people in
   * the talent pool, best first. Answers 422 unless the vacancy is published.
   */
  async rankCvs(jobId: string, limit: number = MAX_CV_MATCHES, signal?: AbortSignal): Promise<CvJobMatchList> {
    const { data } = await api.get<CvJobMatchList>(`/jobs/${encodeURIComponent(jobId)}/cv-matches`, {
      params: { limit },
      signal,
    });
    return data;
  },
};
