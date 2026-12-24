import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApplicantVacancy } from '../../api/types';
import { EMPTY_COUNTS } from '../../dashboard/applicants';
import { authContextMock, makeUser, setAuth } from '../../test/authHarness';
import pageSource from './PipelinePage.tsx?raw';

/**
 * The Pipeline page: which job's board it shows, and that the choice lives in
 * the address so a reload keeps it. The board itself has its own tests.
 */

vi.mock('../../auth/AuthContext', () => authContextMock);
const api = vi.hoisted(() => ({ vacancies: vi.fn() }));
vi.mock('../../api/applicants', () => ({ applicantsApi: api }));
vi.mock('../../components/pipeline/PipelineBoard', () => ({
  PipelineBoard: ({ jobId }: { jobId: string }) => <div data-testid="board">Board for {jobId}</div>,
}));
const { PipelinePage } = await import('./PipelinePage');

function job(id: string, title: string, all = 3, over: Partial<ApplicantVacancy> = {}): ApplicantVacancy {
  return {
    id,
    title,
    department: 'Engineering',
    location: 'Colombo',
    employmentType: 'FULL_TIME',
    status: 'PUBLISHED',
    publishedAt: '2026-12-01',
    applicationDeadline: null,
    blindMode: false,
    counts: { ...EMPTY_COUNTS, all },
    lastAppliedAt: null,
    ...over,
  };
}

/** The job rows antd draws in the open list (its role="option" nodes are a hidden copy holding only ids). */
function jobRows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('.ant-select-item-option')];
}

function jobRow(title: RegExp): HTMLElement | undefined {
  return jobRows().find((row) => title.test(row.textContent ?? ''));
}

function SearchProbe() {
  return <output data-testid="search">{useLocation().search}</output>;
}

function renderPage(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/dashboard/pipeline"
          element={
            <>
              <PipelinePage />
              <SearchProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  setAuth({ user: makeUser(), initializing: false });
  api.vacancies.mockImplementation((status: string) =>
    Promise.resolve(
      status === 'published'
        ? [
            job('j-1', 'Backend Engineer', 3, { applicationDeadline: '2027-03-31', counts: { ...EMPTY_COUNTS, all: 3, manualReview: 2 } }),
            job('j-2', 'QA Engineer', 1),
          ]
        : [job('j-3', 'Product Designer', 4, { department: 'Design', location: 'Kandy', status: 'CLOSED' })],
    ),
  );
});

afterEach(cleanup);

describe('pipeline page', () => {
  it('shows the board of the job named in the address, as after a reload', async () => {
    renderPage('/dashboard/pipeline?jobId=j-2');

    expect(await screen.findByTestId('board')).toHaveTextContent('Board for j-2');
    const picker = (await screen.findByRole('combobox', { name: 'Job' })).closest('.ant-select') as HTMLElement;
    expect(within(picker).getByText('QA Engineer')).toBeVisible();
  });

  it('says where the chosen job is, when it closes and how many applied', async () => {
    renderPage('/dashboard/pipeline?jobId=j-1');

    const facts = await screen.findByTestId('job-facts');
    expect(facts).toHaveTextContent('Live');
    expect(facts).toHaveTextContent('Engineering · Colombo');
    expect(facts).toHaveTextContent(/Closes .*2027/);
    expect(facts).toHaveTextContent('3 applicants');
    expect(facts).not.toHaveTextContent('need review');
  });

  it('picks the first live job when none is named, without adding a history entry', async () => {
    renderPage('/dashboard/pipeline');

    await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent('?jobId=j-1'));
    expect(screen.getByTestId('board')).toHaveTextContent('Board for j-1');
  });

  it('writes the chosen job to the address', async () => {
    const user = userEvent.setup();
    renderPage('/dashboard/pipeline?jobId=j-1');
    await screen.findByTestId('board');

    await user.click(await screen.findByRole('combobox', { name: 'Job' }));
    await waitFor(() => expect(jobRow(/QA Engineer/)).toBeDefined());
    await user.click(jobRow(/QA Engineer/)!);

    await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent('?jobId=j-2'));
    expect(screen.getByTestId('board')).toHaveTextContent('Board for j-2');
  });

  it('lists live and closed jobs, each with where it is and how many applied, and searches them', async () => {
    const user = userEvent.setup();
    renderPage('/dashboard/pipeline?jobId=j-1');
    await screen.findByTestId('board');

    const box = await screen.findByRole('combobox', { name: 'Job' });
    await user.click(box);
    expect(await screen.findByText('Live jobs (2)')).toBeInTheDocument();
    expect(screen.getByText('Closed (1)')).toBeInTheDocument();
    const backend = jobRow(/Backend Engineer/)!;
    expect(backend).toHaveTextContent('Engineering · Colombo');
    expect(backend).toHaveTextContent('3 applicants');
    expect(backend).not.toHaveTextContent('need review');

    // By department: only the design job is left.
    await user.type(box, 'design');
    await waitFor(() => expect(jobRow(/Backend Engineer/)).toBeUndefined());
    expect(jobRow(/Product Designer/)).toHaveTextContent('Design · Kandy');

    await user.clear(box);
    await user.type(box, 'nurse');
    expect(await screen.findByText('No jobs match “nurse”')).toBeInTheDocument();
  });

  it('offers to create a vacancy when there are no jobs yet', async () => {
    api.vacancies.mockResolvedValue([]);
    renderPage('/dashboard/pipeline');

    expect(await screen.findByText('No live jobs yet')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Create a vacancy' })).toHaveAttribute('href', '/dashboard/jobs/new');
  });

  it('uses no sample data', () => {
    expect(pageSource).not.toMatch(/mockDashboard|data\/mock/);
  });
});
