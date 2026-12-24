import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobVacancyResponse } from '../../api/types';
import { authContextMock, makeUser, setAuth } from '../../test/authHarness';
import { makeVacancy } from '../../test/vacancyFixtures';

/**
 * A vacancy's Pipeline tab: who gets it, and that it lives in the address so
 * a reload stays on it. The board itself has its own tests.
 */

vi.mock('../../auth/AuthContext', () => authContextMock);
vi.mock('../../dashboard/TeamSummaryContext', () => ({
  useTeamSummary: () => ({ activeMembers: [], members: [], loading: false }),
}));
const api = vi.hoisted(() => ({ get: vi.fn(), stages: vi.fn(), hiringTeam: vi.fn(), interviewPanels: vi.fn() }));
vi.mock('../../api/jobs', () => ({ jobsApi: api }));
// The vacancy page's interview scorecards card; its own behaviour is tested in InterviewScorecardsCard.test.tsx.
vi.mock('../../api/scorecards', () => ({
  scorecardsApi: { list: () => Promise.resolve([]), get: () => new Promise(() => {}), save: () => new Promise(() => {}) },
}));
vi.mock('../../components/pipeline/PipelineBoard', () => ({
  PipelineBoard: ({ jobId }: { jobId: string }) => <div data-testid="board">Board for {jobId}</div>,
}));
const { VacancyDetailPage } = await import('./VacancyDetailPage');

function SearchProbe() {
  return <output data-testid="search">{useLocation().search}</output>;
}

async function open(url: string, overrides: Partial<JobVacancyResponse> = {}) {
  api.get.mockResolvedValue(makeVacancy({ id: 'v-1', stages: [], ...overrides }));
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/dashboard/jobs/:id"
          element={
            <>
              <VacancyDetailPage />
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
  setAuth({ user: makeUser({ role: 'COMPANY_ADMIN' }), initializing: false });
  api.hiringTeam.mockResolvedValue({ vacancyId: 'v-1', recruiter: null, hiringManager: null, members: [] });
  api.stages.mockResolvedValue([]);
  api.interviewPanels.mockResolvedValue([]);
});

afterEach(cleanup);

describe('vacancy pipeline tab', () => {
  it('opens on the Pipeline tab when the address names it, as after a reload', async () => {
    await open('/dashboard/jobs/v-1?tab=pipeline');

    expect(await screen.findByRole('tab', { name: 'Pipeline', selected: true })).toBeVisible();
    expect(screen.getByTestId('board')).toHaveTextContent('Board for v-1');
  });

  it('writes the tab to the address and clears it on Overview', async () => {
    const user = userEvent.setup();
    await open('/dashboard/jobs/v-1');

    await user.click(await screen.findByRole('tab', { name: 'Pipeline' }));
    await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent('?tab=pipeline'));

    await user.click(screen.getByRole('tab', { name: 'Overview' }));
    await waitFor(() => expect(screen.getByTestId('search')).toBeEmptyDOMElement());
  });

  it('has no Pipeline tab for an interviewer, who does not see the pipeline', async () => {
    setAuth({ user: makeUser({ role: 'INTERVIEWER' }) });
    await open('/dashboard/jobs/v-1?tab=pipeline');

    await screen.findByText('Back to vacancies');
    expect(screen.queryByRole('tab', { name: 'Pipeline' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('board')).not.toBeInTheDocument();
  });

  it('has no Pipeline tab on a draft, which has no candidates yet', async () => {
    await open('/dashboard/jobs/v-1?tab=pipeline', { status: 'DRAFT' });

    await screen.findByText('Back to vacancies');
    expect(screen.queryByRole('tab', { name: 'Pipeline' })).not.toBeInTheDocument();
  });
});
