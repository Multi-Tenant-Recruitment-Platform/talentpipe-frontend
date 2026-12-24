import { beforeEach, describe, expect, it, vi } from 'vitest';
import { describeApplyError } from '../jobs/applyErrors';
import { axiosError } from '../test/http';
import { formatCalendarDate } from '../utils/format';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock('./client', async (original) => ({ ...(await original<typeof import('./client')>()), api }));

const { submitApplication } = await import('./applications');

const CV = new File(['%PDF-1.7'], 'new.pdf', { type: 'application/pdf' });
const APPLICATION = { id: 'app-1', jobId: 'job-1' };

beforeEach(() => {
  api.put.mockReset();
  api.post.mockReset().mockResolvedValue({ data: APPLICATION });
});

describe('submitApplication', () => {
  it('sends the chosen CV with the application, leaving the profile alone', async () => {
    await expect(submitApplication('job-1', CV)).resolves.toEqual(APPLICATION);
    const [path, body] = api.post.mock.calls[0];
    expect(path).toBe('/public/jobs/job-1/applications');
    expect(((body as FormData).get('resume') as File).name).toBe('new.pdf');
    expect(api.put).not.toHaveBeenCalled();
  });

  it('sends no file when the CV on the profile is to be used', async () => {
    await submitApplication('job-1', null);
    expect(api.post).toHaveBeenCalledWith('/public/jobs/job-1/applications', undefined);
  });
});

describe('describeApplyError', () => {
  it('sends someone who has already applied to their applications', () => {
    const { message, link } = describeApplyError(axiosError(409));
    expect(message).toMatch(/already applied/);
    expect(link?.to).toBe('/applications');
  });

  it('shows the closing date in the server’s sentence the way the rest of the site does', () => {
    expect(describeApplyError(axiosError(422, 'Applications for this vacancy closed on 2026-12-01.'))).toEqual({
      message: `Applications for this vacancy closed on ${formatCalendarDate('2026-12-01')}.`,
    });
  });

  it('passes on why the server refused a CV', () => {
    expect(describeApplyError(axiosError(400, 'That file is not a PDF.')).message).toBe('That file is not a PDF.');
  });

  it.each([
    [404, /no longer available/],
    [500, /could not submit your application/],
  ])('explains a %i', (status, expected) => {
    expect(describeApplyError(axiosError(status)).message).toMatch(expected);
  });
});
