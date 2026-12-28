import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CandidateApplicationResponse, JobDetail } from '../api/types';

/**
 * Behaviour of the candidate's Applied jobs page. The applications API and the
 * public job lookup are mocked; each test starts by waiting for the list.
 */

const listMyApplications = vi.fn<() => Promise<CandidateApplicationResponse[]>>();
const getPublicJob = vi.fn<(id: string) => Promise<JobDetail | null>>();
const withdrawApplication = vi.fn<(id: string) => Promise<void>>();
vi.mock('../api/applications', () => ({ listMyApplications, withdrawApplication }));
vi.mock('../api/publicJobs', () => ({ getPublicJob }));

const { MyApplicationsPage } = await import('./MyApplicationsPage');
const { REFRESH_INTERVAL_MS } = await import('../candidate/useMyApplications');

function application(overrides: Partial<CandidateApplicationResponse>): CandidateApplicationResponse {
  return {
    id: 'a-1',
    jobId: 'j-1',
    candidateId: 'c-1',
    tenantId: 't-1',
    jobTitle: 'Data Analyst',
    status: 'IN_REVIEW',
    createdAt: '2026-10-24T10:00:00Z',
    updatedAt: '2026-10-24T10:00:00Z',
    withdrawnAt: null,
    ...overrides,
  };
}

const APPLICATIONS = [
  application({ id: 'a-1', jobId: 'j-1', jobTitle: 'Data Analyst', status: 'IN_REVIEW' }),
  application({
    id: 'a-2',
    jobId: 'j-2',
    tenantId: 't-2',
    jobTitle: 'Front Office Executive',
    status: 'REJECTED',
    createdAt: '2026-10-01T10:00:00Z',
    updatedAt: '2026-10-05T10:00:00Z',
  }),
];

const ADVERTS: Record<string, JobDetail> = {
  'j-1': { id: 'j-1', slug: 'data-analyst-lumora', title: 'Data Analyst', companyName: 'Lumora Technologies' },
};

function renderPage() {
  return render(
    <MemoryRouter>
      <MyApplicationsPage />
    </MemoryRouter>,
  );
}

/** The application rows only, not the steps inside each row's track. */
const rows = () => Array.from(screen.getByRole('list', { name: 'Your applications' }).children);
const rowFor = (title: string) => screen.getByRole('heading', { name: title }).closest('li')!;

beforeEach(() => {
  listMyApplications.mockResolvedValue(APPLICATIONS);
  getPublicJob.mockImplementation(async (id) => ADVERTS[id] ?? null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('MyApplicationsPage', () => {
  it('frames the application a notification points at, reading the list again and lifting the filter', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Link to="/?application=a-2">the notification</Link>
        <MyApplicationsPage />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { name: 'Data Analyst' });
    await user.click(screen.getByText('Active (1)'));
    expect(screen.queryByRole('heading', { name: 'Front Office Executive' })).not.toBeInTheDocument();
    expect(listMyApplications).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('link', { name: 'the notification' }));

    await screen.findByRole('heading', { name: 'Front Office Executive' });
    expect(rowFor('Front Office Executive')).toHaveAttribute('aria-current', 'true');
    expect(rowFor('Front Office Executive')).toHaveFocus();
    expect(rowFor('Data Analyst')).not.toHaveAttribute('aria-current');
    expect(listMyApplications).toHaveBeenCalledTimes(2);
  });

  it('lists each application with its company, date and colour-coded status', async () => {
    renderPage();
    const analyst = await screen.findByRole('heading', { name: 'Data Analyst' });
    const row = analyst.closest('li')!;

    expect(within(row).getByRole('link', { name: 'Data Analyst' })).toHaveAttribute('href', '/jobs/data-analyst-lumora');
    expect(within(row).getByText('Lumora Technologies')).toBeInTheDocument();
    expect(within(row).getByText(/Applied on/)).toBeInTheDocument();
    expect(within(row).getByText('In review', { selector: '.ant-tag' })).toHaveClass('bg-primary-50');
    expect(within(row).getByRole('list', { name: 'Application progress' })).toBeInTheDocument();
  });

  it('shows a closed advert without a link, and a rejection on the Closed step', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Front Office Executive' });
    const row = rowFor('Front Office Executive');

    expect(within(row).queryByRole('link')).not.toBeInTheDocument();
    expect(within(row).getByText(/Listing closed/)).toBeInTheDocument();
    expect(within(row).getByText('Rejected')).toHaveClass('bg-error-bg');
    const track = within(row).getByRole('list', { name: 'Application progress' });
    const current = within(track)
      .getAllByRole('listitem')
      .find((item) => item.getAttribute('aria-current') === 'step');
    expect(current).toHaveTextContent('Closed');
    expect(within(row).getByText(/Updated/)).toBeInTheDocument();
  });

  it('marks the current real stage on the track', async () => {
    listMyApplications.mockResolvedValue([
      application({ status: 'SHORTLISTED', currentStageType: 'INTERVIEW' }),
    ]);
    renderPage();
    await screen.findByRole('heading', { name: 'Data Analyst' });
    const track = screen.getByRole('list', { name: 'Application progress' });
    const current = within(track)
      .getAllByRole('listitem')
      .find((item) => item.getAttribute('aria-current') === 'step');
    expect(current).toHaveTextContent('Interview');
    const steps = within(track).getAllByRole('listitem').map((item) => item.textContent);
    expect(steps).toHaveLength(4);
    expect(steps.join(' ')).toContain('Applied');
    expect(steps.join(' ')).toContain('In review');
    expect(steps.join(' ')).toContain('Hired');
  });

  it('filters to active or closed applications', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Data Analyst' });

    await user.click(screen.getByText('Closed (1)'));
    expect(screen.queryByRole('heading', { name: 'Data Analyst' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Front Office Executive' })).toBeInTheDocument();

    await user.click(screen.getByText('Active (1)'));
    expect(screen.getByRole('heading', { name: 'Data Analyst' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Front Office Executive' })).not.toBeInTheDocument();
  });

  it('withdraws an open application after asking, and offers nothing on a closed one', async () => {
    const user = userEvent.setup();
    withdrawApplication.mockResolvedValue(undefined);
    renderPage();
    await screen.findByRole('heading', { name: 'Data Analyst' });
    expect(within(rowFor('Front Office Executive')).queryByRole('button', { name: /Withdraw/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Withdraw your application for Data Analyst' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Withdraw this application?' });
    expect(withdrawApplication).not.toHaveBeenCalled();
    listMyApplications.mockResolvedValue([{ ...APPLICATIONS[0], status: 'WITHDRAWN' }, APPLICATIONS[1]]);
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw application' }));

    expect(withdrawApplication).toHaveBeenCalledWith('a-1');
    expect(await screen.findByText('Withdrawn', { selector: '.ant-tag' })).toBeInTheDocument();
  });

  it('shows a hire with its date under Closed, with nothing left to withdraw', async () => {
    listMyApplications.mockResolvedValue([
      ...APPLICATIONS,
      application({
        id: 'a-3',
        jobId: 'j-3',
        jobTitle: 'Technical Writer',
        status: 'HIRED',
        currentStageType: 'ONBOARD',
        updatedAt: '2026-12-20T10:00:00Z',
        hiredAt: '2026-12-20T10:00:00Z',
      }),
    ]);
    renderPage();
    await screen.findByRole('heading', { name: 'Technical Writer' });
    await userEvent.setup().click(screen.getByText('Closed (2)'));

    const row = rowFor('Technical Writer');
    expect(row).toHaveTextContent('Hired on Dec 20, 2026');
    expect(row).toHaveTextContent('Congratulations, you got the job.');
    expect(row.querySelector('[aria-current="step"]')).toHaveTextContent('Hired');
    expect(within(row).queryByRole('button', { name: /Withdraw/ })).not.toBeInTheDocument();
  });

  it('says why when an application cannot be withdrawn', async () => {
    const user = userEvent.setup();
    withdrawApplication.mockRejectedValue(new Error('offline'));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Withdraw your application for Data Analyst' }));
    await user.click(screen.getByRole('button', { name: 'Withdraw application' }));

    expect(await screen.findByText(/couldn't withdraw this application/)).toBeInTheDocument();
  });

  it('invites a candidate with no applications to browse jobs', async () => {
    listMyApplications.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('No applications yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Browse jobs/ })).toBeInTheDocument();
  });

  it('offers a retry when the list cannot be loaded', async () => {
    const user = userEvent.setup();
    listMyApplications.mockRejectedValueOnce(new Error('offline'));
    renderPage();
    expect(await screen.findByText("Couldn't load your applications")).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Data Analyst' })).toBeInTheDocument();
  });

  it('picks up a status change on its own, without a reload', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    await screen.findByText('In review', { selector: '.ant-tag' });

    listMyApplications.mockResolvedValue([
      { ...APPLICATIONS[0], status: 'SHORTLISTED', updatedAt: '2026-10-26T10:00:00Z' },
      APPLICATIONS[1],
    ]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS);
    });

    expect(within(rowFor('Data Analyst')).getByText('Shortlisted', { selector: '.ant-tag' })).toBeInTheDocument();
    // Adverts are looked up once, not on every refresh.
    expect(getPublicJob).toHaveBeenCalledTimes(2);
    expect(rows()).toHaveLength(2);
  });
});
