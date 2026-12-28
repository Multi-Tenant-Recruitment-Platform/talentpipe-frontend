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
  async listForApplication(applicationId: string, signal?: AbortSignal): Promise<Interview[]> {
    const { data } = await api.get<Interview[]>(
      `/applications/${encodeURIComponent(applicationId)}/interviews`,
      { signal },
    );
    return data;
  },

  async schedule(applicationId: string, request: ScheduleInterviewRequest): Promise<Interview> {
    const { data } = await api.post<Interview>(
      `/applications/${encodeURIComponent(applicationId)}/interviews`,
      request,
    );
    return data;
  },

  async detail(interviewId: string, signal?: AbortSignal): Promise<Interview> {
    const { data } = await api.get<Interview>(`/interviews/${encodeURIComponent(interviewId)}`, { signal });
    return data;
  },

  async reschedule(interviewId: string, request: RescheduleInterviewRequest): Promise<Interview> {
    const { data } = await api.patch<Interview>(`/interviews/${encodeURIComponent(interviewId)}`, request);
    return data;
  },

  async cancel(interviewId: string): Promise<Interview> {
    const { data } = await api.post<Interview>(`/interviews/${encodeURIComponent(interviewId)}/cancel`);
    return data;
  },

  async submitFeedback(interviewId: string, request: InterviewFeedbackRequest): Promise<Interview> {
    const { data } = await api.post<Interview>(
      `/interviews/${encodeURIComponent(interviewId)}/feedback`,
      request,
    );
    return data;
  },

  async mineForCandidate(signal?: AbortSignal): Promise<CandidateInterview[]> {
    const { data } = await api.get<CandidateInterview[]>('/candidates/me/interviews', { signal });
    return data;
  },

  async mineForInterviewer(signal?: AbortSignal): Promise<InterviewerInterview[]> {
    const { data } = await api.get<InterviewerInterview[]>('/interviews/mine', { signal });
    return data;
  },
};
