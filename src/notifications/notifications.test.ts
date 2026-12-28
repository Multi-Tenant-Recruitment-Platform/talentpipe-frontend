import { describe, expect, it } from 'vitest';
import type { AppNotification, NotificationType } from '../api/types';
import { can, type Permission } from '../auth/permissions';
import { makeUser } from '../test/authHarness';
import { DEMO_INTERVIEWER, DEMO_OWNER, DEMO_RECRUITER } from '../test/demoMembers';
import { makeNotification } from '../test/notificationFixtures';
import { describeNotification, notificationPath, notificationsPath } from './notifications';

const as = (user: Parameters<typeof can>[0]) => (permission: Permission) => can(user, permission);
const owner = as(DEMO_OWNER);
const recruiter = as(DEMO_RECRUITER);
const interviewer = as(DEMO_INTERVIEWER);
const candidate = as(makeUser({ role: 'CANDIDATE', tenantId: null, tenantName: null }));

const interview = { id: 'i-1', roundName: 'Technical interview', startAt: '2099-01-15T05:00:00Z', timeZone: 'Asia/Colombo' };
const aboutInterview = (type: NotificationType) => makeNotification({ type, interview });
const toCandidate = (overrides: Partial<AppNotification>) =>
  makeNotification({ applicantName: null, companyName: 'Acme', ...overrides });

describe('what a company member reads and opens', () => {
  it.each<[NotificationType, string, string]>([
    ['NEW_APPLICATION', 'Kasun Perera applied', '/dashboard/applicants/j-1/a-1'],
    ['APPLICATION_WITHDRAWN', 'Kasun Perera withdrew their application', '/dashboard/applicants/j-1/a-1'],
  ])('%s', (type, title, path) => {
    const notification = makeNotification({ type });
    expect(describeNotification(notification, owner)).toMatchObject({ title, detail: 'Backend Engineer' });
    expect(notificationPath(notification, owner)).toBe(path);
  });

  it.each<[NotificationType, string, string]>([
    ['INTERVIEW_SCHEDULED', "You're interviewing Kasun Perera", '/dashboard/interviews?interview=i-1'],
    ['INTERVIEW_RESCHEDULED', 'Your interview with Kasun Perera has changed', '/dashboard/interviews?interview=i-1'],
    ['INTERVIEW_CANCELLED', 'Your interview with Kasun Perera was cancelled', '/dashboard/interviews?interview=i-1'],
    ['INTERVIEW_PANEL_REMOVED', "You're no longer on an interview panel", '/dashboard/interviews'],
    ['FEEDBACK_OWED', 'Your feedback on Kasun Perera is due', '/dashboard/interviews/i-1/feedback'],
  ])('%s', (type, title, path) => {
    const text = describeNotification(aboutInterview(type), interviewer);
    expect(text.title).toBe(title);
    expect(text.detail).toContain('Backend Engineer · Technical interview');
    expect(notificationPath(aboutInterview(type), interviewer)).toBe(path);
  });

  it('never opens My interviews for someone who may not enter it', () => {
    for (const type of ['INTERVIEW_SCHEDULED', 'INTERVIEW_RESCHEDULED', 'INTERVIEW_CANCELLED', 'FEEDBACK_OWED'] as const) {
      expect(notificationPath(aboutInterview(type), recruiter)).toBe('/dashboard/applicants/j-1/a-1');
    }
    expect(notificationPath(aboutInterview('INTERVIEW_PANEL_REMOVED'), recruiter)).toBe('/dashboard/notifications');
  });

  it('shows the blind label exactly as the server sent it', () => {
    const notification = makeNotification({ applicantName: 'Applicant #3' });
    expect(describeNotification(notification, owner).title).toBe('Applicant #3 applied');
  });

  it('still reads and opens something for a kind a newer server sends', () => {
    const notification = makeNotification({ type: 'SOMETHING_NEW' as NotificationType });
    expect(describeNotification(notification, owner).title).not.toBe('');
    expect(notificationPath(notification, owner)).toBe('/dashboard/applicants/j-1/a-1');
  });
});

describe('what a candidate reads and opens', () => {
  it.each([
    ['IN_REVIEW', 'Your application is being reviewed'],
    ['SHORTLISTED', 'You made the shortlist'],
    ['HIRED', "You're hired!"],
    ['REJECTED', "Your application wasn't taken forward"],
  ] as const)('a status change to %s', (applicationStatus, title) => {
    const notification = toCandidate({ type: 'APPLICATION_STATUS_CHANGED', applicationStatus });
    expect(describeNotification(notification, candidate)).toMatchObject({ title, detail: 'Backend Engineer · Acme' });
    expect(notificationPath(notification, candidate)).toBe('/applications?application=a-1');
  });

  it.each([
    ['INTERVIEW_SCHEDULED', 'You have an interview with Acme'],
    ['INTERVIEW_RESCHEDULED', 'Your interview with Acme has changed'],
    ['INTERVIEW_CANCELLED', 'Your interview with Acme was cancelled'],
  ] as const)('%s', (type, title) => {
    const notification = toCandidate({ type, interview });
    expect(describeNotification(notification, candidate).title).toBe(title);
    expect(notificationPath(notification, candidate)).toBe('/interviews?interview=i-1');
  });
});

it('keeps each list where its reader belongs', () => {
  expect(notificationsPath(candidate)).toBe('/notifications');
  expect(notificationsPath(interviewer)).toBe('/dashboard/notifications');
});
