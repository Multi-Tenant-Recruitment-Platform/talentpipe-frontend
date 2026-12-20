import { buildCandidatePayload, toCandidateFormState, validateCandidateValues } from '../candidate/candidateProfile';
import { ApplyError } from '../jobs/applyErrors';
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

export interface SubmittedApplication {
  application: CandidateApplicationResponse;
  /**
   * The candidate did not choose the Talent Pool, but taking them back out of
   * it failed after the upload. They must be told, so they can do it themselves.
   */
  leftInTalentPool: boolean;
}

/**
 * Applies for one vacancy: uploads the CV if a new one was chosen, then sends
 * the application with the Talent Pool choice.
 * Endpoint: POST /api/v1/applications/jobs/{jobId} (CANDIDATE only).
 *
 * <p>The server attaches the CV on the candidate's profile to the application
 * and keeps that copy, whatever happens to the profile afterwards. It only
 * accepts a CV from a Talent Pool member, though. So for someone who is not
 * one, the upload joins them and, unless they ticked the box and the
 * application went through, they are taken straight back out.</p>
 *
 * @param resume a newly chosen CV; null to apply with the one on the profile
 */
export async function submitApplication(
  jobId: string,
  request: JobApplicationRequest,
  resume: File | null,
): Promise<SubmittedApplication> {
  if (MOCK_APPLICATIONS) {
    await new Promise((resolve) => setTimeout(resolve, MOCK_LATENCY_MS));
    return { application: mockApplication(jobId), leftInTalentPool: false };
  }
  if (!resume) {
    return { application: await sendApplication(jobId, request), leftInTalentPool: false };
  }

  // Checked first, so an application that will be refused never touches the profile's CV.
  if ((await listMyApplications()).some((application) => application.jobId === jobId)) {
    throw new ApplyError('already-applied');
  }
  const profile = await candidatesApi.getMine();
  if (Object.keys(validateCandidateValues(toCandidateFormState(profile).values)).length > 0) {
    throw new ApplyError('profile-incomplete');
  }

  await uploadCv(profile, resume);
  let application: CandidateApplicationResponse;
  try {
    application = await sendApplication(jobId, request);
  } catch (err) {
    // They did not apply, so they have not joined anything either.
    if (!profile.inTalentPool && !(await leaveTalentPool(profile))) {
      throw new ApplyError('left-in-talent-pool', err);
    }
    throw err;
  }
  const mustLeave = !profile.inTalentPool && !request.includeInTalentPool;
  return { application, leftInTalentPool: mustLeave && !(await leaveTalentPool(profile)) };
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
 * Puts the CV on the candidate's profile. Everything else is sent back as it
 * is stored: what they typed for this one application never edits the profile.
 */
async function uploadCv(profile: MyCandidateProfileResponse, cvFile: File): Promise<void> {
  const state = { ...toCandidateFormState(profile), addToTalentPool: true };
  const upload = () => candidatesApi.saveMine(buildCandidatePayload({ ...state, cvFile }));
  try {
    try {
      await upload();
    } catch (err) {
      // The server can refuse to replace a CV in one save (its "one active CV"
      // index answers 409): take the old one off first, then add the new one.
      if (!profile.cv || apiErrorCode(err) !== 'CONFLICT') throw err;
      await candidatesApi.saveMine(buildCandidatePayload({ ...state, removeExistingCv: true }));
      await upload();
    }
  } catch (err) {
    // No answer at all: the save may still have gone through, so undo it if we can.
    if (!profile.inTalentPool && apiErrorStatus(err) === null) await leaveTalentPool(profile);
    throw new ApplyError('cv-upload', err);
  }
}

/** Takes the candidate back out of the Talent Pool; answers whether that worked. */
async function leaveTalentPool(profile: MyCandidateProfileResponse): Promise<boolean> {
  const payload = () => buildCandidatePayload({ ...toCandidateFormState(profile), addToTalentPool: false });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await candidatesApi.saveMine(payload());
      return true;
    } catch {
      // One more try: leaving someone in the pool against their choice is worth a second request.
    }
  }
  return false;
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
