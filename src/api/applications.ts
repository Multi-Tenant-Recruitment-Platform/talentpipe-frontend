import { api } from './client';
import type { CandidateApplicationResponse, JobApplicationResponse } from './types';

/**
 * The signed-in candidate's own applications with their current status.
 * Endpoint: GET /api/v1/applications (CANDIDATE only). Always the live API:
 * the mock board's jobs are never stored, so there is nothing to list for them.
 */
export async function listMyApplications(): Promise<CandidateApplicationResponse[]> {
  const { data } = await api.get<CandidateApplicationResponse[]>('/applications');
  return data;
}

/** Withdraws the candidate's own application; the hiring team is told. Final: the job can't be applied to again. */
export async function withdrawApplication(applicationId: string): Promise<void> {
  await api.delete(`/applications/${encodeURIComponent(applicationId)}`);
}

/** Follows the public job board: mock jobs can only be applied to in mock mode. */
const USE_MOCK = import.meta.env.VITE_PUBLIC_JOBS_SOURCE === 'mock';

const MOCK_LATENCY_MS = 800;

/**
 * Applies to one vacancy as the signed-in candidate, with the CV as the
 * `resume` file part. Endpoint: POST /api/v1/public/jobs/{id}/applications
 * (CANDIDATE only); a second application to the same job answers 409.
 */
export async function submitApplication(jobId: string, resume: File): Promise<JobApplicationResponse> {
  if (USE_MOCK) {
    await new Promise((resolve) => setTimeout(resolve, MOCK_LATENCY_MS));
    return { id: crypto.randomUUID(), jobId, status: 'APPLIED', createdAt: new Date().toISOString() };
  }
  const body = new FormData();
  body.append('resume', resume);
  const { data } = await api.post<JobApplicationResponse>(`/public/jobs/${encodeURIComponent(jobId)}/applications`, body);
  return data;
}
