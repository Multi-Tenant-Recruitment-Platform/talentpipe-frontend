import { beforeEach, describe, expect, it, vi } from 'vitest';
import { describeApplyError } from '../jobs/applyErrors';
import { axiosError } from '../test/http';
import type { JobApplicationRequest, MyCandidateProfileResponse } from './types';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock('./client', async (original) => ({ ...(await original<typeof import('./client')>()), api }));

const { submitApplication } = await import('./applications');

const PROFILE: MyCandidateProfileResponse = {
  id: 'c-1',
  fullName: 'Stored Name',
  email: 'stored@example.com',
  phone: '+94 77 123 4567',
  identityCardNumber: '200012345678',
  photoUrl: null,
  inTalentPool: false,
  cv: null,
};
const MEMBER = { ...PROFILE, inTalentPool: true, cv: { fileName: 'old.pdf', sizeBytes: 10, url: null } };
const REQUEST: JobApplicationRequest = {
  fullName: 'Typed Name',
  email: 'typed@example.com',
  phone: '0770000000',
  location: null,
  currentTitle: null,
  yearsOfExperience: null,
  portfolioUrl: null,
  coverLetter: null,
  consentGiven: true,
  includeInTalentPool: false,
};
const TICKED = { ...REQUEST, includeInTalentPool: true };
const CV = new File(['%PDF-1.7'], 'new.pdf', { type: 'application/pdf' });
const APPLICATION = { id: 'app-1', jobId: 'job-1' };

/** The calls that changed something, in order: each upload's fields, and the application. */
let sent: string[];
const coded = (status: number, code: string) => {
  const error = axiosError(status);
  return { ...error, response: { ...error.response, data: { message: 'boom', code } } };
};

function given(profile: MyCandidateProfileResponse, applications: { jobId: string }[] = []) {
  api.get.mockImplementation((path: string) => Promise.resolve({ data: path === '/applications' ? applications : profile }));
}

beforeEach(() => {
  sent = [];
  given(PROFILE);
  api.put.mockReset().mockImplementation((_path: string, form: FormData) => {
    const cv = form.get('cv');
    sent.push(`pool=${String(form.get('addToTalentPool'))}${cv instanceof File ? ` cv=${cv.name}` : ''}${form.has('removeCv') ? ' removeCv' : ''}`);
    return Promise.resolve({ data: PROFILE });
  });
  api.post.mockReset().mockImplementation((path: string) => {
    sent.push(`POST ${path}`);
    return Promise.resolve({ data: APPLICATION });
  });
});

const APPLIED = 'POST /applications/jobs/job-1';
const failure = (promise: Promise<unknown>) => promise.then(() => Promise.reject(new Error('went through')), describeApplyError);

describe('submitApplication', () => {
  it('without a new CV, only sends the application, with the Talent Pool choice', async () => {
    await expect(submitApplication('job-1', REQUEST, null)).resolves.toEqual({ application: APPLICATION, leftInTalentPool: false });
    expect(sent).toEqual([APPLIED]);
    expect(api.post).toHaveBeenCalledWith('/applications/jobs/job-1', REQUEST);
  });

  it('ticked: uploads the CV first, applies, and leaves the candidate in the pool', async () => {
    await submitApplication('job-1', TICKED, CV);
    expect(sent).toEqual(['pool=true cv=new.pdf', APPLIED]);
    expect(api.post).toHaveBeenCalledWith('/applications/jobs/job-1', expect.objectContaining({ includeInTalentPool: true }));
  });

  it('unticked: takes the candidate back out of the pool the upload needed', async () => {
    const result = await submitApplication('job-1', REQUEST, CV);
    expect(sent).toEqual(['pool=true cv=new.pdf', APPLIED, 'pool=false']);
    expect(result.leftInTalentPool).toBe(false);
  });

  it('unticked: never removes someone who was already a member', async () => {
    given(MEMBER);
    await submitApplication('job-1', REQUEST, CV);
    expect(sent).toEqual(['pool=true cv=new.pdf', APPLIED]);
  });

  it('keeps the stored profile: what was typed for this application does not overwrite it', async () => {
    await submitApplication('job-1', TICKED, CV);
    const form = api.put.mock.calls[0][1] as FormData;
    expect(form.get('fullName')).toBe('Stored Name');
    expect(form.get('email')).toBe('stored@example.com');
    expect(form.get('identityCardNumber')).toBe('200012345678');
  });

  it('reports a candidate it could not take out of the pool', async () => {
    const save = api.put.getMockImplementation()!;
    api.put.mockImplementation((path: string, form: FormData) =>
      form.get('addToTalentPool') === 'false' ? Promise.reject(axiosError(500)) : save(path, form),
    );
    await expect(submitApplication('job-1', REQUEST, CV)).resolves.toEqual({ application: APPLICATION, leftInTalentPool: true });
  });

  it('replaces a stored CV in two steps when the server refuses to in one', async () => {
    given(MEMBER);
    api.put.mockRejectedValueOnce(coded(409, 'CONFLICT'));
    await submitApplication('job-1', REQUEST, CV);
    expect(sent).toEqual(['pool=true removeCv', 'pool=true cv=new.pdf', APPLIED]);
  });

  it('leaves the profile alone when they have already applied', async () => {
    given(PROFILE, [{ jobId: 'job-1' }]);
    const { message, link } = await failure(submitApplication('job-1', TICKED, CV));
    expect(message).toMatch(/already applied/);
    expect(link?.to).toBe('/applications');
    expect(sent).toEqual([]);
  });

  it('says they have already applied when the server answers 409', async () => {
    api.post.mockRejectedValue(axiosError(409));
    expect((await failure(submitApplication('job-1', REQUEST, null))).message).toMatch(/already applied/);
  });

  it('passes on the closed vacancy’s reason, and undoes joining the pool even when it was ticked', async () => {
    api.post.mockRejectedValue(axiosError(422, 'Applications for this vacancy closed on 1 December 2026.'));
    expect((await failure(submitApplication('job-1', TICKED, CV))).message).toBe(
      'Applications for this vacancy closed on 1 December 2026.',
    );
    expect(sent).toEqual(['pool=true cv=new.pdf', 'pool=false']);
  });

  it('does not apply when the CV is refused, and says why', async () => {
    api.put.mockRejectedValue(axiosError(400, 'That file is not a PDF.'));
    expect((await failure(submitApplication('job-1', REQUEST, CV))).message).toBe(
      'Your application was not sent: That file is not a PDF.',
    );
    expect(sent).toEqual([]);
    expect(api.put).toHaveBeenCalledTimes(1);
  });

  it('sends them to their profile when it lacks what an upload needs', async () => {
    given({ ...PROFILE, identityCardNumber: null });
    expect((await failure(submitApplication('job-1', REQUEST, CV))).link?.to).toBe('/profile');
    expect(sent).toEqual([]);
  });
});
