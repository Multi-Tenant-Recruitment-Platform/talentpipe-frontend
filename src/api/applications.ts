import { api } from './client';
import type { CandidateApplicationResponse } from './types';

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
 *
 * @param resume the CV to send; null to send the one on the profile
 */
export async function submitApplication(jobId: string, resume: File | null): Promise<CandidateApplicationResponse> {
  if (USE_MOCK) {
    await new Promise((resolve) => setTimeout(resolve, MOCK_LATENCY_MS));
    return mockApplication(jobId);
  }
  let body: FormData | undefined;
  if (resume) {
    body = new FormData();
    body.append('resume', resume);
  }
  const { data } = await api.post<CandidateApplicationResponse>(
    `/public/jobs/${encodeURIComponent(jobId)}/applications`,
    body,
  );
  return data;
}

function mockApplication(jobId: string): CandidateApplicationResponse {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    jobId,
    candidateId: '',
    tenantId: '',
    jobTitle: '',
    status: 'APPLIED',
    createdAt: now,
    updatedAt: now,
    withdrawnAt: null,
  };
}
