import { api } from './client';
import type {
  CandidateInterview,
  Interview,
  InterviewFeedbackRequest,
  InterviewerInterview,
  RescheduleInterviewRequest,
  ScheduleInterviewRequest,
} from './types';

/**
 * Interviews: scheduling, rescheduling, cancelling, feedback and the two
 * "my own interviews" lists. Tenant scope always comes from the access token.
 */
export const interviewsApi = {
  listForApplication(applicationId: string, signal?: AbortSignal): Promise<Interview[]> {
    return api
      .get<Interview[]>(`/applications/${encodeURIComponent(applicationId)}/interviews`, { signal })
      .then(({ data }) => data);
  },

  schedule(applicationId: string, request: ScheduleInterviewRequest): Promise<Interview> {
    return api
      .post<Interview>(`/applications/${encodeURIComponent(applicationId)}/interviews`, request)
      .then(({ data }) => data);
  },

  detail(interviewId: string, signal?: AbortSignal): Promise<Interview> {
    return api
      .get<Interview>(`/interviews/${encodeURIComponent(interviewId)}`, { signal })
      .then(({ data }) => data);
  },

  reschedule(interviewId: string, request: RescheduleInterviewRequest): Promise<Interview> {
    return api
      .patch<Interview>(`/interviews/${encodeURIComponent(interviewId)}`, request)
      .then(({ data }) => data);
  },

  cancel(interviewId: string): Promise<Interview> {
    return api
      .post<Interview>(`/interviews/${encodeURIComponent(interviewId)}/cancel`)
      .then(({ data }) => data);
  },

  submitFeedback(interviewId: string, request: InterviewFeedbackRequest): Promise<Interview> {
    return api
      .post<Interview>(`/interviews/${encodeURIComponent(interviewId)}/feedback`, request)
      .then(({ data }) => data);
  },

  mineForCandidate(signal?: AbortSignal): Promise<CandidateInterview[]> {
    return api.get<CandidateInterview[]>('/candidates/me/interviews', { signal }).then(({ data }) => data);
  },

  mineForInterviewer(signal?: AbortSignal): Promise<InterviewerInterview[]> {
    return api.get<InterviewerInterview[]>('/interviews/mine', { signal }).then(({ data }) => data);
  },
};
