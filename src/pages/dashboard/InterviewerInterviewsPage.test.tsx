import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InterviewerInterview, Scorecard, ScorecardSummary } from '../../api/types';
import { authContextMock, setAuth } from '../../test/authHarness';
import { DEMO_MEMBERS } from '../../test/demoMembers';
import { at, makeInterviewerInterview as make } from '../../test/interviewFixtures';

vi.mock('../../auth/AuthContext', () => authContextMock);
const mineForInterviewer = vi.fn<() => Promise<InterviewerInterview[]>>();
const submitFeedback = vi.fn();
vi.mock('../../api/interviews', () => ({ interviewsApi: { mineForInterviewer, submitFeedback } }));
const scorecard = vi.fn<() => Promise<Scorecard>>();
const scorecards = vi.fn<(jobId: string) => Promise<ScorecardSummary[]>>();
vi.mock('../../api/pipelineBoard', () => ({ pipelineBoardApi: { scorecard, scorecards } }));

const { InterviewerInterviewsPage, InterviewFeedbackRoute } = await import('./InterviewerInterviewsPage');
const { RequirePermission } = await import('../../components/RequirePermission');

const NOW = Date.now();
const owed = make({ id: 'owed', candidateName: 'Applicant #3', ...at(NOW, -180) });
const upcoming = make({
  id: 'next',
  applicationId: 'a-2',
  jobId: 'j-2',
  jobTitle: 'QA Engineer',
  stageId: 's-hr',
  roundName: 'HR interview',
  candidateName: 'Kavindi Silva',
  ...at(NOW, 60 * 48),
});
const done = make({ id: 'done', candidateName: 'Ruwan Dias', feedbackSubmitted: true, ...at(NOW, -60 * 72) });

/** The address, with its filters, so a test can check it. */
function Address() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}
const address = () => screen.getByTestId('address').textContent;

function renderPage(entry = '/dashboard/interviews') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Address />
      <Routes>
        <Route
          path="/dashboard/interviews"
          element={
            <RequirePermission permission="interviews.conduct">
              <InterviewerInterviewsPage />
            </RequirePermission>
          }
        >
          <Route path=":interviewId/feedback" element={<InterviewFeedbackRoute />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  setAuth({ user: DEMO_MEMBERS.Interviewer, initializing: false });
  mineForInterviewer.mockResolvedValue([upcoming, done, owed]);
  scorecards.mockImplementation((jobId) =>
    Promise.resolve(
      jobId === 'j-1'
        ? [
            { stageId: 's-tech', stageName: 'Technical interview', position: 2, defined: true, criterionCount: 1 },
            { stageId: 's-final', stageName: 'Final interview', position: 3, defined: true, criterionCount: 1 },
          ]
        : [{ stageId: 's-hr', stageName: 'HR interview', position: 2, defined: true, criterionCount: 1 }],
    ),
  );
  scorecard.mockResolvedValue({
    stageId: 's-tech',
    stageName: 'Technical interview',
    maxScore: 10,
    updatedAt: null,
    criteria: [{ id: 'c-1', position: 0, name: 'Problem solving', guidance: null, maxScore: 10 }],
  });
});
afterEach(cleanup);

describe('InterviewerInterviewsPage', () => {
  it('frames the interview a notification points at, on whichever tab it is now', async () => {
    const { unmount } = renderPage('/dashboard/interviews?interview=next');
    const next = (await screen.findByRole('link', { name: 'Kavindi Silva' })).closest('li')!;
    expect(next).toHaveAttribute('aria-current', 'true');
    expect(next).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Applicant #3' }).closest('li')).not.toHaveAttribute('aria-current');
    unmount();

    renderPage('/dashboard/interviews?interview=done');
    const finished = (await screen.findByRole('link', { name: 'Ruwan Dias' })).closest('li')!;
    expect(finished).toHaveAttribute('aria-current', 'true');

    // Choosing a tab moves on from the notification.
    await userEvent.setup().click(screen.getByText('To do (2)'));
    expect(await screen.findByRole('link', { name: 'Applicant #3' })).toBeInTheDocument();
    expect(address()).toBe('/dashboard/interviews');
  });

  it('lists feedback owed and upcoming interviews, each opening its candidate', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Feedback you owe (1)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Upcoming (1)' })).toBeInTheDocument();
    // The name exactly as the server sent it, so blind hiring holds.
    expect(screen.getByRole('link', { name: 'Applicant #3' })).toHaveAttribute('href', '/dashboard/applicants/j-1/a-1');
    expect(screen.getByRole('link', { name: 'Kavindi Silva' })).toHaveAttribute(
      'href',
      '/dashboard/applicants/j-2/a-2',
    );
    expect(screen.queryByText('Ruwan Dias')).not.toBeInTheDocument();
  });

  it('says which round of the job it is only when the job has several', async () => {
    renderPage();
    expect(await screen.findByText(/Round 1 of 2/)).toBeInTheDocument();
    expect(screen.getAllByText(/Round \d of \d/)).toHaveLength(1);
  });

  it('still lists the interviews when a job’s rounds cannot be read', async () => {
    scorecards.mockRejectedValue(new Error('404'));
    renderPage();
    expect(await screen.findByText(/QA Engineer · HR interview/)).toBeInTheDocument();
    expect(screen.queryByText(/Round \d of \d/)).not.toBeInTheDocument();
  });

  it('offers what fits the moment: join before it ends, feedback after it starts', async () => {
    renderPage();
    expect(await screen.findByRole('link', { name: /Join interview with Kavindi Silva/ })).toHaveAttribute(
      'href',
      'https://meet.example.com/abc',
    );
    expect(screen.queryByRole('link', { name: /Join interview with Applicant #3/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Give feedback/ })).toHaveLength(1);
  });

  it('sends feedback, then moves the interview from To do to Completed', async () => {
    const user = userEvent.setup();
    submitFeedback.mockResolvedValue({});
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Give feedback on Applicant #3' }));
    expect(await screen.findByText('Applicant #3 · Backend Engineer')).toBeInTheDocument();
    expect(address()).toBe('/dashboard/interviews/owed/feedback');

    fireEvent.change(await screen.findByLabelText('Score for Problem solving'), { target: { value: '8' } });
    // Nothing is recommended on the interviewer's behalf.
    await user.click(screen.getByRole('button', { name: /Submit feedback/ }));
    expect(await screen.findByText('Choose a recommendation.')).toBeInTheDocument();
    expect(submitFeedback).not.toHaveBeenCalled();

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Recommendation' }));
    fireEvent.click(await screen.findByTitle('Strong hire'));
    mineForInterviewer.mockResolvedValue([upcoming, done, { ...owed, feedbackSubmitted: true }]);
    await user.click(screen.getByRole('button', { name: /Submit feedback/ }));

    expect(await screen.findByText(/Your feedback on Applicant #3 was sent/)).toBeInTheDocument();
    expect(submitFeedback).toHaveBeenCalledWith('owed', {
      recommendation: 'STRONG_HIRE',
      scores: [{ criterionId: 'c-1', score: 8 }],
    });
    await waitFor(() => expect(address()).toBe('/dashboard/interviews'));
    expect(screen.queryByRole('heading', { name: /Feedback you owe/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Completed (2)' }));
    expect(await screen.findByRole('link', { name: 'Applicant #3' })).toBeInTheDocument();
    await waitFor(() => expect(address()).toBe('/dashboard/interviews?tab=completed'));
  });

  it('explains a feedback link that cannot be used, instead of showing the form', async () => {
    renderPage('/dashboard/interviews/done/feedback');
    expect(await screen.findByText("You've already sent your feedback")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Submit feedback/ })).not.toBeInTheDocument();
  });

  it('filters by the job in the address', async () => {
    renderPage('/dashboard/interviews?job=j-2');
    expect(await screen.findByRole('link', { name: 'Kavindi Silva' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Applicant #3' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Filter by job' })).toBeInTheDocument();
  });

  it('marks a cancelled interview and offers nothing to do for it', async () => {
    mineForInterviewer.mockResolvedValue([{ ...upcoming, status: 'CANCELLED' }]);
    renderPage();
    const row = (await screen.findByRole('link', { name: 'Kavindi Silva' })).closest('li') as HTMLElement;
    expect(within(row).getByText('Cancelled')).toBeInTheDocument();
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'To do (0)' })).toBeInTheDocument();
  });

  it('shows loading, then a way to retry when the list cannot be read', async () => {
    mineForInterviewer.mockRejectedValueOnce(new Error('offline'));
    renderPage();
    expect(screen.getByText('Loading your interviews…')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: /Try again/ }));
    expect(await screen.findByRole('link', { name: 'Kavindi Silva' })).toBeInTheDocument();
  });

  it('tells no interviews apart from nothing left to do', async () => {
    mineForInterviewer.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('No interviews yet')).toBeInTheDocument();

    cleanup();
    mineForInterviewer.mockResolvedValue([done]);
    renderPage();
    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
  });

  it('is closed to a member who does not conduct interviews', async () => {
    setAuth({ user: DEMO_MEMBERS.Recruiter, initializing: false });
    renderPage();
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'My interviews' })).not.toBeInTheDocument());
    expect(mineForInterviewer).not.toHaveBeenCalled();
  });
});
