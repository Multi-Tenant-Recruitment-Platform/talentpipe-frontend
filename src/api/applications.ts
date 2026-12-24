import { buildCandidatePayload, toCandidateFormState, validateCandidateValues } from '../candidate/candidateProfile';
import { ApplyError, type ProfileChange } from '../jobs/applyErrors';
import { candidatesApi } from './candidates';
import { api } from './client';
import { apiErrorCode, apiErrorStatus } from './errors';
import type { CandidateApplicationResponse, JobApplicationRequest, MyCandidateProfileResponse } from './types';

/**
 * The signed-in candidate's own applications with their current status.
 * Endpoint: GET /api/v1/applications (CANDIDATE only). Always the live API:
 * the mock board's jobs are never stored, so there is nothing to list for them.
 */
export async function listMyApplications(): Promise<CandidateApplicationResponse[]> {
  const { data } = await api.get<CandidateApplicationResponse[]>('/applications');
  return data;
}

/** Follows the public job board: mock jobs can only be applied to in mock mode. */
export const MOCK_APPLICATIONS = import.meta.env.VITE_PUBLIC_JOBS_SOURCE === 'mock';

const MOCK_LATENCY_MS = 800;

/**
 * Applies for one vacancy: uploads the CV if a new one was chosen, then sends
 * the application with the Talent Pool choice.
 * Endpoint: POST /api/v1/applications/jobs/{jobId} (CANDIDATE only).
 *
 * <p>The server attaches the CV on the candidate's profile to the application,
 * and only lets Talent Pool members have one there. So a new CV is taken only
 * from a member or from someone who ticked the box: nobody is ever put in the
 * pool, even for a moment, without having chosen it.</p>
 *
 * <p>The upload changes the profile before the server decides on the
 * application. If the application is then refused, the error says what changed.</p>
 *
 * @param resume a newly chosen CV; null to apply with the one on the profile, if any
 */
export async function submitApplication(
  jobId: string,
  request: JobApplicationRequest,
  resume: File | null,
): Promise<CandidateApplicationResponse> {
  if (MOCK_APPLICATIONS) {
    await new Promise((resolve) => setTimeout(resolve, MOCK_LATENCY_MS));
    return mockApplication(jobId);
  }
  if (!resume) return sendApplication(jobId, request);

  // Spares the profile's CV when they have already applied. A vacancy that closed
  // while the form was open is only found out below, after the upload.
  if ((await listMyApplications()).some((application) => application.jobId === jobId)) {
    throw new ApplyError('already-applied');
  }
  const profile = await candidatesApi.getMine();
  if (!profile.inTalentPool && !request.includeInTalentPool) throw new ApplyError('cv-needs-talent-pool');
  if (Object.keys(validateCandidateValues(toCandidateFormState(profile).values)).length > 0) {
    throw new ApplyError('profile-incomplete');
  }

  await uploadCv(profile, resume);
  try {
    return await sendApplication(jobId, request);
  } catch (err) {
    throw new ApplyError('refused-after-upload', err, profile.inTalentPool ? 'cv-saved' : 'cv-saved-and-joined');
  }
}

async function sendApplication(jobId: string, request: JobApplicationRequest): Promise<CandidateApplicationResponse> {
  try {
    const { data } = await api.post<CandidateApplicationResponse>(
      `/applications/jobs/${encodeURIComponent(jobId)}`,
      request,
    );
    return data;
  } catch (err) {
    throw apiErrorStatus(err) === 409 ? new ApplyError('already-applied', err) : err;
  }
}

/**
 * Puts the CV on the profile of a Talent Pool member, or of someone who ticked
 * the box to become one. The rest of the profile is sent back as it is stored.
 */
async function uploadCv(profile: MyCandidateProfileResponse, cvFile: File): Promise<void> {
  const state = { ...toCandidateFormState(profile), addToTalentPool: true };
  const upload = () => candidatesApi.saveMine(buildCandidatePayload({ ...state, cvFile }));
  let oldCvRemoved = false;
  try {
    try {
      await upload();
    } catch (err) {
      // The server can refuse to replace a CV in one save (its "one active CV"
      // index answers 409): take the old one off first, then add the new one.
      if (!profile.cv || apiErrorCode(err) !== 'CONFLICT') throw err;
      await candidatesApi.saveMine(buildCandidatePayload({ ...state, removeExistingCv: true }));
      oldCvRemoved = true;
      await upload();
    }
  } catch (err) {
    let change: ProfileChange | undefined = oldCvRemoved ? 'cv-removed' : undefined;
    // No answer at all: the save may still have gone through.
    if (apiErrorStatus(err) === null) change = 'unknown';
    throw new ApplyError('cv-upload', err, change);
  }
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
