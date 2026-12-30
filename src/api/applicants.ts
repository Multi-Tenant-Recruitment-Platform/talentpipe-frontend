import { api } from './client';
import type {
  ApplicantHistoryEntry,
  ApplicantPage,
  ApplicantReview,
  ApplicantSummary,
  ApplicantVacancy,
} from './types';

/** Which applicants the list shows; `all` includes withdrawn ones. */
export type ApplicantBand = 'all' | 'pending' | 'manual' | 'auto' | 'hired' | 'rejected';

/** `default`: advanced, then manual review, then pending, then hired, then rejected — highest Semantic Match first within each. */
export type ApplicantSort = 'default' | 'score' | 'appliedAt' | 'name';

export interface ApplicantQuery {
  band: ApplicantBand;
  /** Part of a name or email; ignored by the server in blind mode. */
  q: string;
  sort: ApplicantSort;
  direction?: 'asc' | 'desc';
  page: number;
  size: number;
}

/**
 * A vacancy's applicants, for the recruiter's dashboard.
 *
 * <p>Tenant scope is never sent: the backend derives it from the access token.
 * A vacancy the caller may not see — another workspace's, or one they don't
 * work on without permission to see every applicant — answers 404.</p>
 */
export const applicantsApi = {
  /** One ranked, filtered page, with the counts per group and the vacancy's thresholds. */
  async list(jobId: string, query: ApplicantQuery, signal?: AbortSignal): Promise<ApplicantPage> {
    const { data } = await api.get<ApplicantPage>(`/jobs/${encodeURIComponent(jobId)}/applicants`, {
      params: {
        band: query.band,
        ...(query.q.trim() ? { q: query.q.trim() } : {}),
        sort: query.sort,
        ...(query.direction ? { direction: query.direction } : {}),
        page: query.page,
        size: query.size,
      },
      signal,
    });
    return data;
  },

  /** The counts and when anything last changed — cheap, for polling. */
  async summary(jobId: string, signal?: AbortSignal): Promise<ApplicantSummary> {
    const { data } = await api.get<ApplicantSummary>(`/jobs/${encodeURIComponent(jobId)}/applicants/summary`, {
      signal,
    });
    return data;
  },

  /** The vacancies whose applicants the caller may review, with their counts. Archived ones are never listed. */
  async vacancies(status: ApplicantVacancyStatus, signal?: AbortSignal): Promise<ApplicantVacancy[]> {
    const { data } = await api.get<ApplicantVacancy[]>('/applicants/vacancies', { params: { status }, signal });
    return data;
  },

  /** One application in full: the candidate, the match score, the stages, the history. */
  async review(applicationId: string, signal?: AbortSignal): Promise<ApplicantReview> {
    const { data } = await api.get<ApplicantReview>(`/applications/${encodeURIComponent(applicationId)}/review`, {
      signal,
    });
    return data;
  },

  /**
   * Sends an applicant waiting for a decision to the vacancy's interview
   * stage. `version` is the one on screen: if someone else changed the
   * application since, the server refuses with 409.
   */
  async advanceToInterview(applicationId: string, version: number): Promise<ApplicantReview> {
    const { data } = await api.post<ApplicantReview>(
      `/applications/${encodeURIComponent(applicationId)}/advance-to-interview`,
      { version },
    );
    return data;
  },

  /**
   * Rejects an applicant; the server emails the candidate. Refused with 409
   * when the application changed since `version` was read.
   */
  async reject(applicationId: string, version: number): Promise<void> {
    await api.patch(`/applications/${encodeURIComponent(applicationId)}/status`, { status: 'REJECTED', version });
  },

  /**
   * The CV the candidate applied with, as a file. Refused in blind mode. Fetched through the shared
   * client because the access token lives in memory: an `<iframe src>` or a
   * plain link could not send it.
   */
  async cv(applicationId: string, disposition: 'inline' | 'attachment', signal?: AbortSignal): Promise<Blob> {
    const { data } = await api.get<Blob>(`/applications/${encodeURIComponent(applicationId)}/cv`, {
      params: { disposition },
      responseType: 'blob',
      signal,
    });
    return data;
  },

  /** The application's stage history in time order, each line marked System, Automatic or Manual. */
  async history(applicationId: string, signal?: AbortSignal): Promise<ApplicantHistoryEntry[]> {
    const { data } = await api.get<ApplicantHistoryEntry[]>(
      `/applications/${encodeURIComponent(applicationId)}/history`,
      { signal },
    );
    return data;
  },

  /**
   * Moves an applicant to another stage of their vacancy. `version` is the one
   * on screen: if someone else changed the application since, the server
   * refuses with 409. A move into an interview round with no scorecard answers
   * 422 `SCORECARD_REQUIRED`.
   */
  async moveStage(applicationId: string, stageId: string, version: number): Promise<ApplicantReview> {
    const { data } = await api.patch<ApplicantReview>(
      `/applications/${encodeURIComponent(applicationId)}/stage`,
      { stageId, version },
    );
    return data;
  },

  /**
   * Overrides an automated decision (`AUTO_REJECTED` or `AUTO_ADVANCED`) with a
   * mandatory written reason. Requires `applications.override` permission.
   */
  async overrideDecision(
    applicationId: string,
    body: {
      targetStatus: 'ADVANCED_BY_RECRUITER' | 'REJECTED' | 'MANUAL_REVIEW';
      version: number;
      reason: string;
    },
  ): Promise<ApplicantReview> {
    const { data } = await api.post<ApplicantReview>(
      `/applications/${encodeURIComponent(applicationId)}/override-decision`,
      body,
    );
    return data;
  },
};

/** Live roles, or closed ones whose applicants may still be under review. */
export type ApplicantVacancyStatus = 'published' | 'closed';
