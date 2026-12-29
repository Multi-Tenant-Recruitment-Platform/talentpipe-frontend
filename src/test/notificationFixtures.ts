import type { AppNotification, PageResponse } from '../api/types';

/** A new application as the vacancy's team is told of it; override whatever the test is about. */
export function makeNotification(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 'n-1',
    type: 'NEW_APPLICATION',
    createdAt: '2026-01-10T08:00:00Z',
    read: false,
    applicationId: 'a-1',
    jobId: 'j-1',
    jobTitle: 'Backend Engineer',
    companyName: null,
    applicantName: 'Kasun Perera',
    applicationStatus: null,
    interview: null,
    ...overrides,
  };
}

export function pageOf(
  content: AppNotification[],
  overrides: Partial<PageResponse<AppNotification>> = {},
): PageResponse<AppNotification> {
  return { content, page: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0, ...overrides };
}
