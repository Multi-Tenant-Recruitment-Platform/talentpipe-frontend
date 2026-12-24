import { beforeEach, describe, expect, it, vi } from 'vitest';
import { describeApplyError } from '../jobs/applyErrors';
import { axiosError } from '../test/http';
import { formatCalendarDate } from '../utils/format';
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
  phone: '0770000000',
const REQUEST: JobApplicationRequest = { consentGiven: true, includeInTalentPool: false };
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

const CLOSED = 'Applications for this vacancy closed on 2026-12-01.';
const CLOSED_SHOWN = `Applications for this vacancy closed on ${formatCalendarDate('2026-12-01')}.`;
const joins = () => api.put.mock.calls.filter(([, form]) => (form as FormData).get('addToTalentPool') === 'true');

describe('submitApplication', () => {
  it('without a new CV, only sends the application, with the Talent Pool choice', async () => {
    await expect(submitApplication('job-1', REQUEST, null)).resolves.toEqual(APPLICATION);
    expect(sent).toEqual([APPLIED]);
    expect(api.post).toHaveBeenCalledWith('/applications/jobs/job-1', REQUEST);
  });

  it('ticked: uploads the CV first, then applies', async () => {
    await expect(submitApplication('job-1', TICKED, CV)).resolves.toEqual(APPLICATION);
    expect(sent).toEqual(['pool=true cv=new.pdf', APPLIED]);
    expect(api.post).toHaveBeenCalledWith('/applications/jobs/job-1', TICKED);
  });

  it('unticked: never puts a non-member in the pool, not even to upload', async () => {
    expect((await failure(submitApplication('job-1', REQUEST, CV))).message).toMatch(/include it in the Talent Pool/);
    expect(joins()).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('unticked: a member can still replace their CV, and stays a member', async () => {
    given(MEMBER);
    await submitApplication('job-1', REQUEST, CV);
    expect(sent).toEqual(['pool=true cv=new.pdf', APPLIED]);
  });

  it('keeps the stored profile details when it uploads', async () => {
    await submitApplication('job-1', TICKED, CV);
    const form = api.put.mock.calls[0][1] as FormData;
    expect(form.get('fullName')).toBe('Stored Name');
    expect(form.get('email')).toBe('stored@example.com');
    expect(form.get('identityCardNumber')).toBe('200012345678');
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

  it('shows the closing date in the server’s sentence the way the rest of the site does', async () => {
    api.post.mockRejectedValue(axiosError(422, CLOSED));
    expect(await failure(submitApplication('job-1', REQUEST, null))).toEqual({ message: CLOSED_SHOWN });
  });

  it('tells a member their CV was replaced when the application is then refused', async () => {
    given(MEMBER);
    api.post.mockRejectedValue(axiosError(422, CLOSED));
    const { message, link } = await failure(submitApplication('job-1', REQUEST, CV));
    expect(message).toBe(`${CLOSED_SHOWN} The CV you chose was saved and is now the one on your profile.`);
    expect(link?.to).toBe('/profile');
  });

  it('tells someone who ticked the box that they joined, when the application is then refused', async () => {
    api.post.mockRejectedValue(axiosError(422, CLOSED));
    const { message } = await failure(submitApplication('job-1', TICKED, CV));
    expect(message).toBe(`${CLOSED_SHOWN} The CV you chose was saved to your profile, and you have joined the Talent Pool.`);
  });

  it('keeps the way to their applications when the 409 comes after the upload', async () => {
    given(MEMBER);
    api.post.mockRejectedValue(axiosError(409));
    const { message, link } = await failure(submitApplication('job-1', REQUEST, CV));
    expect(message).toMatch(/already applied.*now the one on your profile/);
    expect(link?.to).toBe('/applications');
  });

  it('says the old CV is gone when the second half of a replacement is refused', async () => {
    given(MEMBER);
    const save = api.put.getMockImplementation()!;
    api.put
      .mockRejectedValueOnce(coded(409, 'CONFLICT'))
      .mockImplementationOnce(save)
      .mockRejectedValueOnce(axiosError(400, 'That file is not a PDF.'));
    const { message, link } = await failure(submitApplication('job-1', REQUEST, CV));
    expect(message).toMatch(/not a PDF\. Your previous CV was removed from your profile/);
    expect(link?.to).toBe('/profile');
    expect(sent).toEqual(['pool=true removeCv']);
  });

  it('asks them to check their profile when the upload gets no answer', async () => {
    given(MEMBER);
    api.put.mockRejectedValue({ isAxiosError: true });
    const { message, link } = await failure(submitApplication('job-1', REQUEST, CV));
    expect(message).toMatch(/could not confirm whether the CV on your profile changed/);
    expect(link?.to).toBe('/profile');
    expect(sent).toEqual([]);
  });

  it('does not apply when the CV is refused, and says why', async () => {
    api.put.mockRejectedValue(axiosError(400, 'That file is not a PDF.'));
    expect(await failure(submitApplication('job-1', TICKED, CV))).toEqual({
      message: 'Your application was not sent: That file is not a PDF.',
    });
    expect(sent).toEqual([]);
    expect(api.put).toHaveBeenCalledTimes(1);
  });

  it('sends them to their profile when it lacks what an upload needs', async () => {
    given({ ...PROFILE, identityCardNumber: null });
    expect((await failure(submitApplication('job-1', TICKED, CV))).link?.to).toBe('/profile');
    expect(sent).toEqual([]);
  });

  it.each([
    [404, /no longer available/],
    [500, /could not submit your application/],
  ])('explains a %i', async (status, expected) => {
    api.post.mockRejectedValue(axiosError(status));
    expect((await failure(submitApplication('job-1', REQUEST, null))).message).toMatch(expected);
  });
});
