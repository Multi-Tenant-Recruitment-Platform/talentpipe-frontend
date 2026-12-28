import { api } from './client';
import type { CompanySuspensionLog, PlatformCompany } from './types';

/**
 * Platform-owner company controls (S10-BE1.1). Every endpoint is restricted to
 * the SUPER_ADMIN role on the server; the SPA only decides whether to show the
 * page. Nothing here sends candidate or member personal data.
 */
export const platformApi = {
  /** Every company on the platform, with its current status and latest action. */
  async listCompanies(): Promise<PlatformCompany[]> {
    const { data } = await api.get<PlatformCompany[]>('/platform/companies');
    return data;
  },

  /** Suspends a company; a reason is required and recorded in the audit trail. */
  async suspend(tenantId: string, reason: string): Promise<PlatformCompany> {
    const { data } = await api.post<PlatformCompany>(
      `/platform/companies/${encodeURIComponent(tenantId)}/suspend`,
      { reason },
    );
    return data;
  },

  /** Reactivates a suspended company; a reason is required and recorded. */
  async reactivate(tenantId: string, reason: string): Promise<PlatformCompany> {
    const { data } = await api.post<PlatformCompany>(
      `/platform/companies/${encodeURIComponent(tenantId)}/reactivate`,
      { reason },
    );
    return data;
  },

  /** The recorded suspend/reactivate history for one company, newest first. */
  async history(tenantId: string): Promise<CompanySuspensionLog[]> {
    const { data } = await api.get<CompanySuspensionLog[]>(
      `/platform/companies/${encodeURIComponent(tenantId)}/history`,
    );
    return data;
  },
};
