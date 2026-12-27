import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authContextMock, setAuth } from '../../test/authHarness';
import { DEMO_MEMBERS, type DemoMemberName } from '../../test/demoMembers';

/**
 * The overview every member lands on. It used to be the admin's overview for
 * everyone: an interviewer saw the whole company's funnel, schedule and team
 * activity. Each section now shows only to a member whose role reaches what
 * it is about.
 */

vi.mock('../../auth/AuthContext', () => authContextMock);
const counts = vi.fn(() => Promise.resolve({ DRAFT: 1, PUBLISHED: 3, CLOSED: 0, ARCHIVED: 0 }));
vi.mock('../../api/jobs', () => ({ jobsApi: { counts } }));
const teamList = vi.fn(() => Promise.resolve([]));
vi.mock('../../api/team', () => ({ teamApi: { list: teamList, invite: vi.fn() } }));

const vacancies = vi.fn(() =>
  Promise.resolve([
    { id: 'v-1', title: 'Backend Engineer', counts: { all: 7, pending: 3, manualReview: 2 } },
    { id: 'v-2', title: 'QA Engineer', counts: { all: 4, pending: 0, manualReview: 0 } },
  ]),
);
vi.mock('../../api/applicants', () => ({ applicantsApi: { vacancies } }));

const { OverviewPage } = await import('./OverviewPage');
const { TeamSummaryProvider } = await import('../../dashboard/TeamSummaryContext');

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

function renderAs(name: DemoMemberName) {
  setAuth({ user: DEMO_MEMBERS[name], initializing: false });
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <TeamSummaryProvider>
        <Routes>
          <Route path="/dashboard" element={<OverviewPage />} />
          <Route path="/dashboard/jobs/new" element={<p>new vacancy form</p>} />
        </Routes>
      </TeamSummaryProvider>
    </MemoryRouter>,
  );
}

const SECTIONS = [
  'Active jobs',
  'Your active jobs',
  'Applicants to live roles',
  'Waiting for your review',
  'Pending invites',
  'Applicants to review',
  'Your work here',
] as const;

const SHOWS: Record<DemoMemberName, (typeof SECTIONS)[number][]> = {
  Owner: [
    'Active jobs',
    'Applicants to live roles',
    'Waiting for your review',
    'Pending invites',
    'Applicants to review',
  ],
  Recruiter: ['Active jobs', 'Applicants to live roles', 'Waiting for your review', 'Applicants to review'],
  Interviewer: ['Your active jobs', 'Your work here'],
  'Hiring Coordinator': [
    'Your active jobs',
    'Applicants to live roles',
    'Waiting for your review',
    'Pending invites',
    'Applicants to review',
  ],
  'Junior Recruiter': ['Your active jobs', 'Your work here'],
};

describe('the overview', () => {
  it.each(Object.keys(SHOWS) as DemoMemberName[])('shows the %s only their sections', async (name) => {
    renderAs(name);
    await waitFor(() => expect(counts).toHaveBeenCalled());

    const shown = SECTIONS.filter((section) => screen.queryByText(section, { exact: true }) !== null);
    expect(shown).toEqual(SHOWS[name]);
  });

  it("counts only the vacancies the member can see, from the server's scoped count", async () => {
    renderAs('Interviewer');
    expect(await screen.findByText('3')).toBeInTheDocument();
    expect(counts).toHaveBeenCalledTimes(1);
  });

  it('adds up the applicants of live roles, and links those waiting for a decision', async () => {
    renderAs('Recruiter');

    expect(await screen.findByText('11')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Backend Engineer' })).toHaveAttribute(
      'href',
      '/dashboard/applicants/v-1?band=pending',
    );
    expect(screen.getByText('5 to review')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'QA Engineer' })).not.toBeInTheDocument();
  });

  it('says so when the applicants cannot be loaded, instead of showing a figure', async () => {
    vacancies.mockRejectedValueOnce(new Error('down'));
    renderAs('Recruiter');

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t load your applicants/);
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('never asks for company-wide applicants without pipeline.view', async () => {
    renderAs('Interviewer');
    await waitFor(() => expect(counts).toHaveBeenCalled());
    expect(vacancies).not.toHaveBeenCalled();
  });

  it('never asks for the team without team.view', async () => {
    renderAs('Recruiter');
    await waitFor(() => expect(counts).toHaveBeenCalled());
    expect(teamList).not.toHaveBeenCalled();
  });

  it.each([
    ['Owner', true],
    ['Recruiter', true],
    ['Junior Recruiter', true],
    ['Interviewer', false],
    ['Hiring Coordinator', false],
  ] as const)('offers "Post a job" to the %s: %s', (name, offered) => {
    renderAs(name);
    expect(screen.queryByRole('button', { name: /post a job/i }) !== null).toBe(offered);
  });

  it.each([
    ['Owner', true],
    ['Hiring Coordinator', true],
    ['Recruiter', false],
    ['Interviewer', false],
    ['Junior Recruiter', false],
  ] as const)('offers "Invite member" to the %s: %s', (name, offered) => {
    renderAs(name);
    expect(screen.queryByRole('button', { name: /invite member/i }) !== null).toBe(offered);
  });

  it('"Post a job" opens the vacancy form', async () => {
    renderAs('Recruiter');
    await userEvent.click(screen.getByRole('button', { name: /post a job/i }));
    expect(screen.getByText('new vacancy form')).toBeInTheDocument();
  });

  it('points a member with a narrow role at their vacancies', () => {
    renderAs('Interviewer');
    expect(screen.getByRole('link', { name: 'Job Vacancies' })).toHaveAttribute('href', '/dashboard/jobs');
  });
});
