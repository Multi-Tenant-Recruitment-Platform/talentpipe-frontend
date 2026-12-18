import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardCard, PipelineBoard as PipelineBoardData } from '../../api/types';
import { authContextMock, makeUser, setAuth } from '../../test/authHarness';
import { BOARD_POLL_INTERVAL_MS } from '../../dashboard/usePipelineBoard';

/**
 * The live board against mocked board and applicants APIs: what each column
 * says, how a move is made without a mouse, what happens when the server
 * refuses one, and who gets the move controls at all.
 */

vi.mock('../../auth/AuthContext', () => authContextMock);
const boardApi = vi.hoisted(() => ({ board: vi.fn(), move: vi.fn(), scorecard: vi.fn(), saveScorecard: vi.fn() }));
vi.mock('../../api/pipelineBoard', () => ({ pipelineBoardApi: boardApi }));
const applicants = vi.hoisted(() => ({ summary: vi.fn(), review: vi.fn() }));
vi.mock('../../api/applicants', () => ({ applicantsApi: applicants }));
const { PipelineBoard } = await import('./PipelineBoard');

function card(applicationId: string, name: string, stageId: string, over: Partial<BoardCard> = {}): BoardCard {
  return {
    applicationId,
    candidateName: name,
    score: 84,
    scoreStatus: 'SCORED',
    reviewStatus: 'AUTO_ADVANCED',
    status: 'APPLIED',
    appliedAt: '2026-12-01T09:00:00Z',
    stageId,
    version: 2,
    ...over,
  };
}

function makeBoard(over: Partial<PipelineBoardData> = {}): PipelineBoardData {
  return {
    jobId: 'job-1',
    blind: false,
    thresholds: { auto: 80, manual: 70, fromPipeline: true },
    lastChangedAt: '2026-12-01T10:00:00Z',
    stages: [
      { id: 'applied', name: 'Applied', type: 'POST_APPLICATION', position: 0, count: 2, scorecardDefined: null },
      { id: 'screen', name: 'AI Screening', type: 'SCREENING', position: 1, count: 1, scorecardDefined: null },
      { id: 'tech', name: 'Technical Interview', type: 'INTERVIEW', position: 2, count: 0, scorecardDefined: false },
    ],
    cards: [
      card('a', 'Nimal Perera', 'applied'),
      card('b', 'Amal Silva', 'applied'),
      card('c', 'Kamal Fernando', 'screen'),
    ],
    inactiveCount: 0,
    ...over,
  };
}

function axiosError(status: number, data: object = {}) {
  return new AxiosError('failed', String(status), undefined, undefined, { status, data } as AxiosResponse);
}

function column(stageId: string) {
  return screen.getByTestId(`board-column-${stageId}`);
}

async function renderBoard() {
  render(
    <MemoryRouter initialEntries={['/dashboard/pipeline?jobId=job-1&view=board']}>
      <PipelineBoard jobId="job-1" />
    </MemoryRouter>,
  );
  await screen.findByRole('region', { name: 'Pipeline board' });
}

/** Opens a card's "Move to" menu and chooses a stage, from the keyboard only. */
async function moveWithKeyboard(user: ReturnType<typeof userEvent.setup>, name: string, stage: string) {
  const trigger = screen.getByRole('button', { name: `Move ${name} to another stage` });
  trigger.focus();
  await user.keyboard('{Enter}');
  const item = await screen.findByRole('menuitem', { name: stage });
  // rc-menu reads the legacy `which` on Enter, which user-event leaves at 0 in
  // jsdom (a browser sets it), so the key press carries every field itself.
  fireEvent.keyDown(item, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13 });
}

beforeEach(() => {
  vi.clearAllMocks();
  setAuth({ user: makeUser({ role: 'COMPANY_ADMIN' }), initializing: false });
  boardApi.board.mockResolvedValue(makeBoard());
  applicants.summary.mockResolvedValue({ counts: {}, lastChangedAt: '2026-12-01T10:00:00Z' });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('pipeline board', () => {
  it('shows each stage with its name, its type and how many candidates are on it', async () => {
    await renderBoard();

    const applied = column('applied');
    expect(within(applied).getByRole('heading', { name: 'Applied' })).toBeVisible();
    expect(within(applied).getByText('Post application')).toBeVisible();
    expect(within(applied).getByLabelText('2 candidates')).toBeVisible();
    expect(within(column('screen')).getByText('Screening')).toBeVisible();
    expect(within(column('tech')).getByText('Interview')).toBeVisible();
    expect(within(column('tech')).getByText('No scorecard')).toBeVisible();
    expect(within(applied).getByText('Nimal Perera')).toBeVisible();
    expect(boardApi.board).toHaveBeenCalledWith('job-1', { includeInactive: false }, expect.anything());
  });

  it('moves a candidate using only the keyboard', async () => {
    const user = userEvent.setup();
    boardApi.move.mockResolvedValue(card('a', 'Nimal Perera', 'screen', { version: 3 }));
    await renderBoard();

    await moveWithKeyboard(user, 'Nimal Perera', 'AI Screening');

    expect(boardApi.move).toHaveBeenCalledWith('a', 'screen', 2);
    await waitFor(() => expect(within(column('screen')).getByText('Nimal Perera')).toBeVisible());
    expect(within(column('applied')).queryByText('Nimal Perera')).not.toBeInTheDocument();
    expect(within(column('screen')).getByLabelText('2 candidates')).toBeVisible();
    expect(await screen.findByText('Moved Nimal Perera to AI Screening.')).toBeVisible();
  });

  it('puts the card back where it was when a move fails', async () => {
    const user = userEvent.setup();
    let fail!: (err: unknown) => void;
    boardApi.move.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    await renderBoard();

    await moveWithKeyboard(user, 'Nimal Perera', 'AI Screening');
    // Shown in its new column at once, before the server answers.
    await waitFor(() => expect(within(column('screen')).getByText('Nimal Perera')).toBeVisible());

    await act(async () => fail(axiosError(500, { message: 'The candidate could not be moved.' })));

    await waitFor(() => expect(within(column('applied')).getByText('Nimal Perera')).toBeVisible());
    expect(within(column('screen')).queryByText('Nimal Perera')).not.toBeInTheDocument();
    expect(within(column('applied')).getByLabelText('2 candidates')).toBeVisible();
    expect(screen.getByText('The candidate could not be moved.')).toBeVisible();
  });

  it('blocks a move into a round with no scorecard, and saving one clears the warning', async () => {
    const user = userEvent.setup();
    boardApi.move.mockRejectedValueOnce(
      axiosError(422, {
        code: 'SCORECARD_REQUIRED',
        message: 'Technical Interview needs an interview scorecard before candidates can move into it.',
        details: { stageId: 'tech', stageName: 'Technical Interview' },
      }),
    );
    boardApi.scorecard.mockResolvedValue({ stageId: 'tech', stageName: 'Technical Interview', criteria: [] });
    boardApi.saveScorecard.mockResolvedValue({
      stageId: 'tech',
      stageName: 'Technical Interview',
      criteria: [{ id: 'k1', position: 0, name: 'Problem solving', guidance: null }],
    });
    await renderBoard();

    await moveWithKeyboard(user, 'Kamal Fernando', 'Technical Interview');

    // The card is back, and the way forward is offered.
    const define = await screen.findByRole('button', { name: 'Define Interview Scorecard' });
    expect(within(column('screen')).getByText('Kamal Fernando')).toBeVisible();
    expect(within(column('tech')).queryByText('Kamal Fernando')).not.toBeInTheDocument();

    await user.click(define);
    await user.type(await screen.findByLabelText('Name'), 'Problem solving');
    await user.click(screen.getByRole('button', { name: 'Save scorecard' }));

    await waitFor(() =>
      expect(boardApi.saveScorecard).toHaveBeenCalledWith('job-1', 'tech', [{ name: 'Problem solving' }]),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Define Interview Scorecard' })).not.toBeInTheDocument(),
    );
    expect(within(column('tech')).queryByText('No scorecard')).not.toBeInTheDocument();

    // And the refused move can be made again in one step.
    boardApi.move.mockResolvedValueOnce(card('c', 'Kamal Fernando', 'tech', { version: 3 }));
    await user.click(screen.getByRole('button', { name: 'Move Kamal Fernando to Technical Interview' }));
    expect(boardApi.move).toHaveBeenLastCalledWith('c', 'tech', 2);
    await waitFor(() => expect(within(column('tech')).getByText('Kamal Fernando')).toBeVisible());
  });

  it('tells someone who may not define scorecards to ask an admin', async () => {
    // May move candidates, but not change a vacancy's set-up.
    setAuth({ user: makeUser({ role: 'CUSTOM', permissions: ['applications.view.all', 'applications.manage'] }) });
    const user = userEvent.setup();
    boardApi.move.mockRejectedValueOnce(
      axiosError(422, { code: 'SCORECARD_REQUIRED', details: { stageId: 'tech', stageName: 'Technical Interview' } }),
    );
    await renderBoard();

    await moveWithKeyboard(user, 'Kamal Fernando', 'Technical Interview');

    expect(await screen.findByText(/Ask a company admin to define one/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Define Interview Scorecard' })).not.toBeInTheDocument();
  });

  it('shows no move controls to someone who may not move candidates', async () => {
    setAuth({ user: makeUser({ role: 'INTERVIEWER' }) });
    await renderBoard();

    expect(screen.getByText('Nimal Perera')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Move .* to another stage$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Drag / })).not.toBeInTheDocument();
    expect(screen.getByText(/You can view this board/)).toBeVisible();
  });

  it('reloads only when the server says something changed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await renderBoard();
    expect(boardApi.board).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BOARD_POLL_INTERVAL_MS);
    });
    expect(applicants.summary).toHaveBeenCalledTimes(1);
    expect(boardApi.board).toHaveBeenCalledTimes(1);

    applicants.summary.mockResolvedValue({ counts: {}, lastChangedAt: '2026-12-01T11:00:00Z' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BOARD_POLL_INTERVAL_MS);
    });
    await waitFor(() => expect(boardApi.board).toHaveBeenCalledTimes(2));
  });

  it('says so when the job is not the viewer to see', async () => {
    boardApi.board.mockRejectedValue(axiosError(404));
    render(
      <MemoryRouter>
        <PipelineBoard jobId="job-1" />
      </MemoryRouter>,
    );
    expect(await screen.findByText("This job isn't available")).toBeVisible();
  });
});
