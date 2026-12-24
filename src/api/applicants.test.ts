import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock('./client', async (original) => ({ ...(await original<typeof import('./client')>()), api }));

const { applicantsApi } = await import('./applicants');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('applicantsApi stage history and move contracts', () => {
  it('loads the stage history from the application history endpoint', async () => {
    const history = [{ type: 'SUBMITTED', origin: 'SYSTEM' }];
    api.get.mockResolvedValue({ data: history });

    await expect(applicantsApi.history('app-1')).resolves.toEqual(history);
    expect(api.get).toHaveBeenCalledWith('/applications/app-1/history', { signal: undefined });
  });

  it('moves an applicant to another stage with the version it was read at', async () => {
    const review = { application: { id: 'app-1', version: 5 } };
    api.patch.mockResolvedValue({ data: review });

    await expect(applicantsApi.moveStage('app-1', 'stage-2', 4)).resolves.toEqual(review);
    expect(api.patch).toHaveBeenCalledWith('/applications/app-1/stage', {
      stageId: 'stage-2',
      version: 4,
    });
  });
});
