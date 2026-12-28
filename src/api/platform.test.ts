import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformCompany } from './types';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('./client', async (original) => ({ ...(await original<typeof import('./client')>()), api }));

const { platformApi } = await import('./platform');

const COMPANY: PlatformCompany = {
  id: 't-1',
  name: 'Acme Corp',
  subdomain: 'acme',
  planTier: 'FREE',
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
  lastAction: null,
  lastReason: null,
  lastChangedAt: null,
  lastActorId: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('platformApi', () => {
  it('lists companies from the platform-admin endpoint', async () => {
    api.get.mockResolvedValue({ data: [COMPANY] });
    await expect(platformApi.listCompanies()).resolves.toEqual([COMPANY]);
    expect(api.get).toHaveBeenCalledWith('/platform/companies');
  });

  it('suspends and reactivates a company with its recorded reason', async () => {
    api.post.mockResolvedValue({ data: COMPANY });
    await platformApi.suspend('t-1', 'Verify billing details');
    expect(api.post).toHaveBeenCalledWith('/platform/companies/t-1/suspend', { reason: 'Verify billing details' });

    await platformApi.reactivate('t-1', 'Billing resolved');
    expect(api.post).toHaveBeenCalledWith('/platform/companies/t-1/reactivate', { reason: 'Billing resolved' });
  });

  it('encodes the tenant id and reads the audit history', async () => {
    api.get.mockResolvedValue({ data: [] });
    await platformApi.history('t 1');
    expect(api.get).toHaveBeenCalledWith('/platform/companies/t%201/history');
  });
});
