import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Overview, OverviewPerson } from '../../api/types';
import { authContextMock, setAuth } from '../../test/authHarness';
import { DEMO_MEMBERS, type DemoMemberName } from '../../test/demoMembers';

/**
 * The overview every member lands on: real figures from the API, narrowed by
 * the server to what the member may see, and never a sample one.
 */

vi.mock('../../auth/AuthContext', () => authContextMock);
const getOverview = vi.fn<() => Promise<Overview>>();
vi.mock('../../api/overview', () => ({ overviewApi: { get: getOverview } }));
const teamList = vi.fn(() => Promise.resolve([] as unknown[]));
vi.mock('../../api/team', () => ({ teamApi: { list: teamList, invite: vi.fn() } }));
const templates = vi.fn(() => Promise.resolve([] as unknown[]));
vi.mock('../../api/pipelineTemplates', () => ({ pipelineTemplatesApi: { list: templates } }));
const vacancies = vi.fn(() =>
  Promise.resolve([
    { id: 'v-1', title: 'Backend Engineer', counts: { all: 7, pending: 3, manualReview: 2 } },
    { id: 'v-2', title: 'QA Engineer', counts: { all: 4, pending: 0, manualReview: 0 } },
  ]),
);
vi.mock('../../api/applicants', () => ({ applicantsApi: { vacancies } }));

const { OverviewPage } = await import('./OverviewPage');
const { TeamSummaryProvider } = await import('../../dashboard/TeamSummaryContext');

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

function person(name: string, overrides: Partial<OverviewPerson> = {}): OverviewPerson {
  return { applicationId: `a-${name}`, jobId: 'v-1', jobTitle: 'Backend Engineer', name, blind: false, ...overrides };
}

const thresholds = { auto: 80, manual: 70, fromPipeline: true };

const months = (...counts: number[]) =>
  counts.map((count, i) => ({ month: `2026-${String(i + 7).padStart(2, '0')}`, count }));

const NO_HIRES: Overview['hires'] = {
  last30Days: 0,
  averageDaysToHire: null,
  months: months(0, 0, 0, 0, 0, 0),
  recent: [],
};

/** Three open jobs with eleven active applicants. */
function figures(overrides: Partial<Overview> = {}): Overview {
  return {
    scope: { allJobs: true, allApplicants: true },
    jobs: { open: 3, drafts: 1, total: 5 },
    applicants: { active: 11, awaitingReview: 5, inInterview: 6, hired: 1, rejected: 1, withdrawn: 0 },
    stages: [
      { type: 'POST_APPLICATION', count: 5 },
      { type: 'SCREENING', count: 0 },
      { type: 'INTERVIEW', count: 6 },
      { type: 'ONBOARD', count: 1 },
    ],
    topCandidates: [{ person: person('Amara Silva'), score: 88, thresholds, appliedAt: daysAgo(2) }],
    interviews: [
      {
        person: person('Bimal Dias'),
        stageName: 'Technical interview',
        interviewers: ['Ruwan Jayasuriya', 'Dilani Fonseka'],
        yours: true,
        since: daysAgo(3),
      },
      { person: person('Chathu Rao'), stageName: 'HR interview', interviewers: [], yours: false, since: daysAgo(20) },
    ],
    activity: [
      {
        id: 'e-1',
        person: person('Bimal Dias'),
        type: 'ADVANCED',
        toStage: 'Technical interview',
        toStatus: null,
        actorName: 'Kasun Perera',
        origin: 'MANUAL',
        at: daysAgo(3),
      },
    ],
    hires: {
      last30Days: 2,
      averageDaysToHire: 23,
      months: months(0, 0, 1, 0, 0, 2),
      recent: [
        {
          person: person('Dinesh Kumara', { jobId: 'v-9', jobTitle: 'Mobile Developer' }),
          hiredAt: '2026-12-20T09:00:00Z',
          hiredBy: 'Kasun Perera',
          daysToHire: 18,
        },
      ],
    },
    ...overrides,
  };
}

const NOTHING: Partial<Overview> = {
  applicants: { active: 0, awaitingReview: 0, inInterview: 0, hired: 0, rejected: 0, withdrawn: 0 },
  stages: figures().stages.map(({ type }) => ({ type, count: 0 })),
  topCandidates: [],
  interviews: [],
  activity: [],
  hires: NO_HIRES,
};

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  getOverview.mockResolvedValue(figures());
});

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

/** The tile holding a figure, found by its label. */
async function tile(label: string): Promise<HTMLElement> {
  const region = await screen.findByRole('region', { name: 'Key figures' });
  return within(region).getByText(label).closest<HTMLElement>('.ant-card')!;
}

/** The card under a heading. */
function card(heading: string) {
  const element = screen.getByRole('heading', { name: heading }).closest<HTMLElement>('.ant-card')!;
  return within(element);
}

describe('the figures', () => {
  it('shows what the API counted, each linked to the list behind it', async () => {
    renderAs('Recruiter');
    await screen.findByText('Amara Silva');

    expect(await tile('Open jobs')).toHaveTextContent(/3.*Open jobs · 1 draft/);
    expect(await tile('Active applicants')).toHaveTextContent('11');
    expect(await tile('Waiting for review')).toHaveTextContent('5');
    expect(await tile('In interviews')).toHaveTextContent('6');
    expect(await tile('Hired')).toHaveTextContent(/2.*Hired · last 30 days/);
    expect(screen.getByRole('link', { name: 'Open jobs' })).toHaveAttribute('href', '/dashboard/jobs');
    expect(screen.getByRole('link', { name: 'Active applicants' })).toHaveAttribute('href', '/dashboard/applicants');
  });

  it('writes out every stage, empty ones too, and who is not counted', async () => {
    renderAs('Recruiter');
    await screen.findByText('Amara Silva');

    const rows = card('Applicants by stage').getAllByRole('listitem').map((row) => row.textContent);
    expect(rows).toEqual(['Applied5 · 42%', 'Screening0 · 0%', 'Interview6 · 50%', 'Hired1 · 8%']);
    expect(screen.getByText('1 rejected applicant is not counted.')).toBeInTheDocument();
  });

  it('lists the best matches with their score, linked to the application', async () => {
    renderAs('Recruiter');

    expect(await screen.findByRole('link', { name: 'Amara Silva' })).toHaveAttribute(
      'href',
      '/dashboard/applicants/v-1/a-Amara%20Silva',
    );
    expect(card('Top candidates').getByLabelText('Semantic Match 88 out of 100')).toBeInTheDocument();
    expect(card('Top candidates').getByText('Strong match')).toBeInTheDocument();
  });

  it('lists who is in interviews, marks your rounds and long waits', async () => {
    renderAs('Recruiter');
    await screen.findByText('Amara Silva');

    const [mine, other] = card('People in interviews').getAllByRole('listitem');
    expect(mine).toHaveTextContent('Your round');
    expect(mine).toHaveTextContent('With Ruwan Jayasuriya, Dilani Fonseka');
    expect(mine).toHaveTextContent('3 days');
    expect(other).not.toHaveTextContent('Your round');
    expect(other).toHaveTextContent('No interviewer chosen yet');
    expect(other).toHaveTextContent('Waiting 20 days');
    expect(screen.getByText('Showing 2 of 6.')).toBeInTheDocument();
  });

  it('tells recent activity as sentences', async () => {
    renderAs('Recruiter');
    await screen.findByText('Amara Silva');
    expect(card('Recent activity').getByRole('listitem')).toHaveTextContent(
      'Bimal Dias was sent to Technical interview by Kasun Perera',
    );
  });

  it('links the jobs waiting for a decision, longest queue first', async () => {
    renderAs('Recruiter');

    expect(await screen.findByRole('link', { name: 'Backend Engineer' })).toHaveAttribute(
      'href',
      '/dashboard/applicants/v-1?band=pending',
    );
    expect(screen.getByText('5 to review')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'QA Engineer' })).not.toBeInTheDocument();
  });

  it('shows blind applicants by the label the server sent', async () => {
    getOverview.mockResolvedValue(
      figures({
        topCandidates: [
          { person: person('Applicant #3', { blind: true }), score: 74, thresholds, appliedAt: daysAgo(1) },
        ],
      }),
    );
    renderAs('Recruiter');
    expect(await screen.findByRole('link', { name: 'Applicant #3' })).toBeInTheDocument();
    expect(screen.getByText('Possible match')).toBeInTheDocument();
  });
});

describe('hires', () => {
  it('gives the average time to hire with the number of hires behind it', async () => {
    renderAs('Recruiter');
    await screen.findByText('Amara Silva');
    expect(card('Hires per month').getByText('23 days')).toBeInTheDocument();
    expect(card('Hires per month').getByText('from application, over 3 hires')).toBeInTheDocument();
  });

  it('writes out every month, quiet ones too', async () => {
    renderAs('Recruiter');
    await screen.findByText('Amara Silva');
    const spoken = within(screen.getByRole('list', { name: 'Hires per month' }))
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.sr-only')?.textContent);
    expect(spoken).toEqual([
      'July 2026: 0 hires',
      'August 2026: 0 hires',
      'September 2026: 1 hire',
      'October 2026: 0 hires',
      'November 2026: 0 hires',
      'December 2026: 2 hires',
    ]);
  });

  it('lists the latest hires, linked to the application', async () => {
    renderAs('Recruiter');
    await screen.findByText('Amara Silva');
    const row = card('Recent hires').getByRole('listitem');
    expect(row).toHaveTextContent('Dinesh Kumara was hired by Kasun Perera');
    expect(row).toHaveTextContent('Hired 18 days after applying');
    expect(within(row).getByRole('link')).toHaveAttribute('href', '/dashboard/applicants/v-9/a-Dinesh%20Kumara');
  });

  it('never shows an average of nothing as a number', async () => {
    getOverview.mockResolvedValue(figures({ hires: { ...figures().hires, ...NO_HIRES, recent: figures().hires.recent } }));
    renderAs('Recruiter');
    await screen.findByText('Amara Silva');
    expect(card('Hires per month').getByText('Not known yet')).toBeInTheDocument();
    expect(card('Hires per month').getByText('Nobody was hired in these six months')).toBeInTheDocument();
    expect(card('Recent hires').getByText('Dinesh Kumara')).toBeInTheDocument();
  });
});

describe('who it is for', () => {
  it.each([
    ['Owner', 'Open jobs', 'Active applicants', true],
    ['Recruiter', 'Open jobs', 'Active applicants', true],
    ['Hiring Coordinator', 'Your open jobs', 'Active applicants', true],
    ['Interviewer', 'Your open jobs', 'Your active applicants', false],
    ['Junior Recruiter', 'Your open jobs', 'Your active applicants', false],
  ] as const)('says whose figures the %s sees', async (name, jobsLabel, applicantsLabel, pipeline) => {
    renderAs(name);
    await screen.findByText('Amara Silva');

    expect(await tile(jobsLabel)).toBeInTheDocument();
    expect(await tile(applicantsLabel)).toBeInTheDocument();
    // The pipeline page needs a permission of its own, so nothing leads there without it.
    expect(screen.queryByRole('link', { name: 'View pipeline' }) !== null).toBe(pipeline);
    expect(screen.queryByRole('link', { name: 'In interviews' }) !== null).toBe(pipeline);
  });

  it('never asks for the team without team.view', async () => {
    renderAs('Recruiter');
    await screen.findByText('Amara Silva');
    expect(teamList).not.toHaveBeenCalled();
  });

  it('points at unanswered invitations, only when there are some', async () => {
    teamList.mockResolvedValueOnce([
      { id: 'm-1', status: 'ACTIVE' },
      { id: 'm-2', status: 'INVITED' },
    ]);
    renderAs('Owner');
    expect(await screen.findByRole('link', { name: '1 invitation is waiting for a reply' })).toHaveAttribute(
      'href',
      '/dashboard/team',
    );
    cleanup();
    renderAs('Owner');
    await screen.findByText('Amara Silva');
    expect(screen.queryByText(/waiting for a reply/)).not.toBeInTheDocument();
  });

  it.each([
    ['Owner', true, true],
    ['Recruiter', true, false],
    ['Junior Recruiter', true, false],
    ['Interviewer', false, false],
    ['Hiring Coordinator', false, true],
  ] as const)('offers the %s "Post a job": %s, "Invite member": %s', (name, post, invite) => {
    renderAs(name);
    expect(screen.queryByRole('button', { name: /post a job/i }) !== null).toBe(post);
    expect(screen.queryByRole('button', { name: /invite member/i }) !== null).toBe(invite);
  });

  it('"Post a job" opens the vacancy form', async () => {
    renderAs('Recruiter');
    await userEvent.click(screen.getByRole('button', { name: /post a job/i }));
    expect(screen.getByText('new vacancy form')).toBeInTheDocument();
  });
});

describe('while loading, and when it fails', () => {
  it('shows no figure before there is one', async () => {
    getOverview.mockReturnValue(new Promise(() => undefined));
    renderAs('Recruiter');
    expect(screen.getAllByText('—')).toHaveLength(5);
    expect(screen.getByText('Loading top candidates…')).toBeInTheDocument();
    await screen.findByText('5 to review');
  });

  it('says so and tries again, with the header still usable', async () => {
    getOverview.mockRejectedValueOnce(new Error('down'));
    renderAs('Recruiter');

    expect(await screen.findByText("We couldn't load your overview")).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Key figures' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /post a job/i })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Amara Silva')).toBeInTheDocument();
  });

  it('keeps the figures when only the jobs to review fail', async () => {
    vacancies.mockRejectedValueOnce(new Error('down'));
    renderAs('Recruiter');
    expect(await screen.findByText("We couldn't load the jobs to review")).toBeInTheDocument();
    expect(await screen.findByText('Amara Silva')).toBeInTheDocument();
  });
});

describe('with nothing to show yet', () => {
  it('gives a new company its first steps instead of zeros', async () => {
    getOverview.mockResolvedValue(figures({ ...NOTHING, jobs: { open: 0, drafts: 0, total: 0 } }));
    templates.mockResolvedValueOnce([{ id: 't-1' }]);
    renderAs('Owner');

    expect(await screen.findByRole('heading', { name: 'Get started' })).toBeInTheDocument();
    expect(await screen.findByText('Done')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Create a pipeline' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Post your first job' })).toHaveAttribute('href', '/dashboard/jobs/new');
    expect(screen.queryByRole('region', { name: 'Key figures' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Invite your team' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('offers only the first steps a role may take', async () => {
    getOverview.mockResolvedValue(figures({ ...NOTHING, jobs: { open: 0, drafts: 0, total: 0 } }));
    renderAs('Recruiter');
    expect(await screen.findByRole('link', { name: 'Post your first job' })).toBeInTheDocument();
    expect(screen.queryByText('Create a hiring pipeline')).not.toBeInTheDocument();
    expect(screen.queryByText('Invite your hiring team')).not.toBeInTheDocument();
    expect(templates).not.toHaveBeenCalled();
  });

  it('tells a member on no job so, instead of showing zeros that look like the company', async () => {
    getOverview.mockResolvedValue(
      figures({
        ...NOTHING,
        scope: { allJobs: false, allApplicants: false },
        jobs: { open: 0, drafts: 0, total: 0 },
      }),
    );
    renderAs('Interviewer');
    expect(await screen.findByText("You're not on any job yet")).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Post a job' })).not.toBeInTheDocument();
  });

  it('explains each empty section once there is a job', async () => {
    getOverview.mockResolvedValue(figures(NOTHING));
    vacancies.mockResolvedValueOnce([]);
    renderAs('Recruiter');

    for (const title of [
      'Nobody is waiting',
      'No candidates to compare',
      'No active applicants',
      'Nobody is in an interview round',
      'No activity yet',
      'No hires yet',
    ]) {
      expect(await screen.findByText(title)).toBeInTheDocument();
    }
  });

  it('says scores are on their way when people wait without one', async () => {
    getOverview.mockResolvedValue(figures({ topCandidates: [] }));
    renderAs('Recruiter');
    await waitFor(() => expect(screen.getByText('No match scores yet')).toBeInTheDocument());
  });
});
