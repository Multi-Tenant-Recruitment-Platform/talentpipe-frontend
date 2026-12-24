import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScorecardSummary } from '../../api/types';
import { authContextMock, makeUser, setAuth } from '../../test/authHarness';
import { makeVacancy } from '../../test/vacancyFixtures';

/**
 * The job page's interview scorecards: "Defined" or "Missing" for each
 * interview round, who may open the editor, and that a save shows at once.
 */

vi.mock('../../auth/AuthContext', () => authContextMock);
const scorecards = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), save: vi.fn() }));
vi.mock('../../api/scorecards', () => ({ scorecardsApi: scorecards }));
const { InterviewScorecardsCard } = await import('./InterviewScorecardsCard');

const ROUNDS: ScorecardSummary[] = [
  { stageId: 'tech', stageName: 'Technical interview', position: 2, defined: true, criterionCount: 3 },
  { stageId: 'final', stageName: 'Final interview', position: 3, defined: false, criterionCount: 0 },
];

/** One round's row in the card (the editor drawer names the round too). */
function round(name: string) {
  return within(screen.getByRole('list', { name: 'Interview rounds' })).getByText(name).closest('li') as HTMLElement;
}

beforeEach(() => {
  vi.resetAllMocks();
  setAuth({ user: makeUser({ role: 'HR_MANAGER' }) });
  scorecards.list.mockResolvedValue(ROUNDS);
});

afterEach(cleanup);

describe('the interview scorecards card', () => {
  it('says which rounds are defined and which are missing', async () => {
    render(<InterviewScorecardsCard vacancy={makeVacancy({ id: 'job-1', status: 'PUBLISHED' })} />);

    await screen.findByRole('list', { name: 'Interview rounds' });
    expect(scorecards.list).toHaveBeenCalledWith('job-1', expect.any(AbortSignal));
    expect(within(round('Technical interview')).getByText('Defined')).toBeVisible();
    expect(within(round('Technical interview')).getByText('3 criteria')).toBeVisible();
    expect(within(round('Final interview')).getByText('Missing')).toBeVisible();
    expect(
      screen.getByText('Candidates can only move into an interview round once its scorecard is defined.'),
    ).toBeVisible();
  });

  it('opens the shared editor and shows the round as defined once saved', async () => {
    const user = userEvent.setup();
    scorecards.get.mockResolvedValue({
      stageId: 'final',
      stageName: 'Final interview',
      maxScore: 10,
      criteria: [],
      updatedAt: null,
    });
    scorecards.save.mockResolvedValue({
      stageId: 'final',
      stageName: 'Final interview',
      maxScore: 10,
      criteria: [
        { id: 'a', position: 0, name: 'Culture add', guidance: null, maxScore: 10 },
        { id: 'b', position: 1, name: 'Motivation', guidance: null, maxScore: 10 },
      ],
      updatedAt: '2026-12-21T10:00:00Z',
    });
    render(<InterviewScorecardsCard vacancy={makeVacancy({ id: 'job-1', status: 'PUBLISHED' })} />);

    await user.click(await screen.findByRole('button', { name: 'Define the scorecard for Final interview' }));
    await user.type(await screen.findByLabelText('Criterion 1 name'), 'Culture add');
    await user.click(screen.getByRole('button', { name: 'Save scorecard' }));

    expect(await screen.findByText(/Scorecard saved for/)).toHaveTextContent('Scorecard saved for Final interview.');
    await waitFor(() => expect(within(round('Final interview')).getByText('Defined')).toBeVisible());
    expect(within(round('Final interview')).getByText('2 criteria')).toBeVisible();
    expect(screen.getByText(/Every interview round has its scorecard/)).toBeVisible();
    expect(scorecards.list).toHaveBeenCalledTimes(1);
  });

  it('lets someone who only schedules interviews edit', async () => {
    setAuth({ user: makeUser({ role: 'CUSTOM', permissions: ['interviews.schedule'] }) });
    render(<InterviewScorecardsCard vacancy={makeVacancy({ id: 'job-1', status: 'PUBLISHED' })} />);

    expect(await screen.findByRole('button', { name: 'Edit the scorecard for Technical interview' })).toBeVisible();
  });

  it('shows an interviewer the status without the editor', async () => {
    setAuth({ user: makeUser({ role: 'CUSTOM', permissions: ['interviews.conduct'] }) });
    render(<InterviewScorecardsCard vacancy={makeVacancy({ id: 'job-1', status: 'PUBLISHED' })} />);

    expect(await screen.findByText('Missing')).toBeVisible();
    expect(screen.queryByRole('button', { name: /scorecard for/ })).not.toBeInTheDocument();
  });

  it('keeps an archived vacancy’s scorecards as they are', async () => {
    render(<InterviewScorecardsCard vacancy={makeVacancy({ id: 'job-1', status: 'ARCHIVED' })} />);

    expect(await screen.findByText('Defined')).toBeVisible();
    expect(screen.queryByRole('button', { name: /scorecard for/ })).not.toBeInTheDocument();
  });

  it('shows nothing for a vacancy without interview rounds', async () => {
    scorecards.list.mockResolvedValue([]);
    const { container } = render(<InterviewScorecardsCard vacancy={makeVacancy({ id: 'job-1' })} />);

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('offers a retry when the rounds cannot be read', async () => {
    const user = userEvent.setup();
    scorecards.list.mockRejectedValueOnce(
      new AxiosError('failed', '500', undefined, undefined, { status: 500, data: {} } as AxiosResponse),
    );
    render(<InterviewScorecardsCard vacancy={makeVacancy({ id: 'job-1' })} />);

    expect(await screen.findByText("We couldn't load the interview scorecards.")).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Technical interview')).toBeVisible();
    expect(scorecards.list).toHaveBeenCalledTimes(2);
  });
});
