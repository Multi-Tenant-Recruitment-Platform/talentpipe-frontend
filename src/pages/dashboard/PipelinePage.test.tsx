import { cleanup, render, screen, waitFor } from '@testing-library/react';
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

function job(id: string, title: string, all = 3): ApplicantVacancy {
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
  };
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
    Promise.resolve(status === 'published' ? [job('j-1', 'Backend Engineer'), job('j-2', 'QA Engineer', 1)] : []),
  );
});

afterEach(cleanup);

describe('pipeline page', () => {
  it('shows the board of the job named in the address, as after a reload', async () => {
    renderPage('/dashboard/pipeline?jobId=j-2');

    expect(await screen.findByTestId('board')).toHaveTextContent('Board for j-2');
    expect(await screen.findByText('QA Engineer · 1 applicant')).toBeVisible();
  });

  it('picks the first live job when none is named, without adding a history entry', async () => {
    renderPage('/dashboard/pipeline');

    await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent('?jobId=j-1'));
    expect(screen.getByTestId('board')).toHaveTextContent('Board for j-1');
  });

  it('writes the chosen job to the address', async () => {
    const user = userEvent.setup();
    renderPage('/dashboard/pipeline?jobId=j-1');
    await screen.findByText('Backend Engineer · 3 applicants');

    await user.click(screen.getByRole('combobox', { name: 'Job' }));
    await user.click(await screen.findByText('QA Engineer · 1 applicant'));

    await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent('?jobId=j-2'));
    expect(screen.getByTestId('board')).toHaveTextContent('Board for j-2');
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
