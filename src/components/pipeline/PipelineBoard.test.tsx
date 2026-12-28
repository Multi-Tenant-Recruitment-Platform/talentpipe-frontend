import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApplicantReview, BoardCard, PipelineBoard as PipelineBoardData } from '../../api/types';
import { authContextMock, makeUser, setAuth } from '../../test/authHarness';
import { BOARD_POLL_INTERVAL_MS } from '../../dashboard/usePipelineBoard';

/**
 * The live board against mocked board and applicants APIs: what each column
 * says, how a move is made by dragging and from the keyboard, what happens when
 * the server refuses one, and who gets the move controls at all.
 */

vi.mock('../../auth/AuthContext', () => authContextMock);
const boardApi = vi.hoisted(() => ({ board: vi.fn(), move: vi.fn(), scorecard: vi.fn(), saveScorecard: vi.fn() }));
vi.mock('../../api/pipelineBoard', () => ({ pipelineBoardApi: boardApi }));
const applicants = vi.hoisted(() => ({
  summary: vi.fn(),
  review: vi.fn(),
  advanceToInterview: vi.fn(),
  history: vi.fn(),
}));
vi.mock('../../api/applicants', () => ({ applicantsApi: applicants }));
vi.mock('../../api/jobs', () => ({ jobsApi: { get: vi.fn().mockRejectedValue(new Error('not needed')), stages: vi.fn() } }));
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

/** What the server answers a move with: the application as it now stands, not a board card. */
function moved(applicationId: string, stageId: string, version = 3): ApplicantReview {
  return {
    candidate: { name: 'Whoever', email: null, phone: null, location: null },
    application: {
      id: applicationId,
      appliedAt: '2026-12-01T09:00:00Z',
      status: 'SHORTLISTED',
      reviewStatus: 'ADVANCED_BY_RECRUITER',
      decidedAt: '2026-12-20T09:00:00Z',
      version,
      vacancy: { id: 'job-1', title: 'Backend Engineer', status: 'PUBLISHED', blindMode: false },
    },
    score: null,
    thresholds: { auto: 80, manual: 70, fromPipeline: true },
    stages: [],
    currentStageId: stageId,
    history: [],
    cv: null,
  };
}

/** The server's refusal of a move into a round with no scorecard. */
const scorecardRequired = () =>
  axiosError(422, {
    code: 'SCORECARD_REQUIRED',
    message: 'The scorecard for this interview has not been defined yet.',
    details: { stageId: 'tech' },
  });

function axiosError(status: number, data: object = {}) {
  return new AxiosError('failed', String(status), undefined, undefined, { status, data } as AxiosResponse);
}

function column(stageId: string) {
  return screen.getByTestId(`board-column-${stageId}`);
}

async function renderBoard(search = '') {
  render(
    <MemoryRouter initialEntries={[`/dashboard/pipeline?jobId=job-1&view=board${search}`]}>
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
  // The menu takes focus a frame after it opens, as it does before anyone can choose from it.
  await waitFor(() => expect(item.closest('[role="menu"]')).toContainElement(document.activeElement as HTMLElement));
  // rc-menu reads the legacy `which` on Enter, which user-event leaves at 0 in
  // jsdom (a browser sets it), so the key press carries every field itself.
  const passedOn = fireEvent.keyDown(item, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13 });
  // Spent on the choice. A browser would otherwise also press whatever takes focus next, like a dialog's Cancel.
  expect(passedOn).toBe(false);
}

/** Lays the columns out side by side, 300px apart: jsdom gives every element an empty box. */
function layOutColumns() {
  const left = ['applied', 'screen', 'tech', 'onboard'];
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const id = this.closest('[data-testid^="board-column-"]')?.getAttribute('data-testid')?.replace('board-column-', '');
    const x = Math.max(0, left.indexOf(id ?? '')) * 300;
    return new DOMRect(x, 0, 280, 400);
  });
}

/** Sends a pointer event. jsdom has no PointerEvent, so it is a mouse event carrying the one field dnd-kit adds. */
async function pointer(target: Element | Document, type: string, clientX: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY: 10 });
  Object.defineProperty(event, 'isPrimary', { value: true });
  await act(async () => {
    target.dispatchEvent(event);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Drags a card by its handle, `columns` columns to the right, with the pointer. */
async function drag(name: string, columns: number) {
  await pointer(screen.getByRole('button', { name: `Drag ${name} to another stage` }), 'pointerdown', 10);
  await pointer(document, 'pointermove', 30);
  // Really being carried: the card in its column, and the copy under the pointer.
  expect(screen.getAllByText(name)).toHaveLength(2);
  await pointer(document, 'pointermove', 10 + columns * 300);
  await pointer(document, 'pointerup', 10 + columns * 300);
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
  vi.restoreAllMocks();
});

describe('hiring', () => {
  const HIRED_AT = '2026-12-20T09:00:00Z';

  function hiringBoard(over: Partial<PipelineBoardData> = {}): PipelineBoardData {
    const board = makeBoard();
    return {
      ...board,
      stages: [
        ...board.stages.map((stage) => (stage.id === 'tech' ? { ...stage, scorecardDefined: true } : stage)),
        { id: 'onboard', name: 'Onboard', type: 'ONBOARD', position: 3, count: 1, scorecardDefined: null },
      ],
      cards: [
        ...board.cards,
        card('h', 'Hana Dias', 'onboard', {
          reviewStatus: 'HIRED',
          status: 'HIRED',
          hiredAt: HIRED_AT,
          stageEnteredAt: HIRED_AT,
          version: 5,
        }),
      ],
      ...over,
    };
  }

  function hired(applicationId: string): ApplicantReview {
    const review = moved(applicationId, 'onboard');
    review.application = { ...review.application, reviewStatus: 'HIRED', status: 'HIRED', hiredAt: HIRED_AT };
    return review;
  }

  beforeEach(() => boardApi.board.mockResolvedValue(hiringBoard()));

  it('asks before marking someone hired, starting on Cancel, and moves nothing until then', async () => {
    const user = userEvent.setup();
    await renderBoard();

    await moveWithKeyboard(user, 'Kamal Fernando', 'Onboard (marks as hired)');

    const dialog = await screen.findByRole('alertdialog', { name: 'Mark Kamal Fernando as hired?' });
    expect(dialog).toHaveTextContent('be rejected or withdraw');
    expect(dialog).not.toHaveTextContent('Their name');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(within(column('screen')).getByText('Kamal Fernando')).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(boardApi.move).not.toHaveBeenCalled();
    expect(within(column('screen')).getByText('Kamal Fernando')).toBeVisible();
  });

  it('marks them hired once confirmed, and shows the date', async () => {
    const user = userEvent.setup();
    boardApi.move.mockResolvedValue(hired('c'));
    await renderBoard();
    const after = hiringBoard();
    after.cards[2] = { ...after.cards[3], applicationId: 'c', candidateName: 'Kamal Fernando' };
    boardApi.board.mockResolvedValue(after);

    await moveWithKeyboard(user, 'Kamal Fernando', 'Onboard (marks as hired)');
    await user.click(await screen.findByRole('button', { name: 'Mark as hired' }));

    expect(boardApi.move).toHaveBeenCalledTimes(1);
    expect(boardApi.move).toHaveBeenCalledWith('c', 'onboard', 2, {});
    expect(await screen.findByText('Kamal Fernando is marked as hired.')).toBeVisible();
    const hiredCard = within(column('onboard')).getByText('Kamal Fernando').closest('[data-testid^="board-card-"]')!;
    expect(hiredCard).toHaveTextContent('Hired on Dec 20, 2026');
  });

  it('asks the same when the card is dragged there', async () => {
    layOutColumns();
    await renderBoard();
    await drag('Kamal Fernando', 3);
    expect(await screen.findByRole('alertdialog', { name: 'Mark Kamal Fernando as hired?' })).toBeVisible();
    expect(boardApi.move).not.toHaveBeenCalled();
    expect(within(column('screen')).getByText('Kamal Fernando')).toBeVisible();
  });

  it('warns that a hidden name will be shown', async () => {
    const user = userEvent.setup();
    boardApi.board.mockResolvedValue(hiringBoard({ blind: true }));
    await renderBoard();
    await moveWithKeyboard(user, 'Kamal Fernando', 'Onboard (marks as hired)');
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      'Their name and contact details will be shown to your team.',
    );
  });

  it('undoes a hire only after asking, and tells the server it is meant', async () => {
    const user = userEvent.setup();
    boardApi.move.mockResolvedValue(moved('h', 'tech', 6));
    await renderBoard();
    boardApi.board.mockResolvedValue(
      hiringBoard({ cards: [...makeBoard().cards, card('h', 'Hana Dias', 'tech', { version: 6 })] }),
    );

    await moveWithKeyboard(user, 'Hana Dias', 'Technical Interview');
    const dialog = await screen.findByRole('alertdialog', { name: 'Undo hiring Hana Dias?' });
    expect(boardApi.move).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Undo hire' }));

    expect(boardApi.move).toHaveBeenCalledWith('h', 'tech', 5, { undoHire: true });
    expect(await screen.findByText('Hana Dias is no longer hired and is back in Technical Interview.')).toBeVisible();
    expect(within(column('tech')).getByText('Hana Dias').closest('[data-testid^="board-card-"]')).not.toHaveTextContent(
      'Hired',
    );
  });

  it('does not repeat a name blind mode hides again', async () => {
    const user = userEvent.setup();
    boardApi.board.mockResolvedValue(hiringBoard({ blind: true }));
    boardApi.move.mockResolvedValue(moved('h', 'tech', 6));
    await renderBoard();
    await moveWithKeyboard(user, 'Hana Dias', 'Technical Interview');
    await user.click(await screen.findByRole('button', { name: 'Undo hire' }));
    expect(await screen.findByText('The candidate is no longer hired and is back in Technical Interview.')).toBeVisible();
  });

  it('puts the card back when someone else got there first', async () => {
    const user = userEvent.setup();
    boardApi.move.mockRejectedValue(axiosError(409, { code: 'CONCURRENT_UPDATE' }));
    await renderBoard();
    await moveWithKeyboard(user, 'Kamal Fernando', 'Onboard (marks as hired)');
    await user.click(await screen.findByRole('button', { name: 'Mark as hired' }));
    expect(await screen.findByText(/Someone else updated this candidate/)).toBeVisible();
    expect(within(column('screen')).getByText('Kamal Fernando')).toBeVisible();
  });

  it('counts the hired apart from the active', async () => {
    await renderBoard();
    expect(screen.getByTestId('board-summary')).toHaveTextContent('3 active · 0 in interview · 1 hired');
  });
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
    expect(boardApi.board).toHaveBeenCalledWith('job-1', { includeInactive: true }, expect.anything());
  });

  it('moves a candidate using only the keyboard', async () => {
    const user = userEvent.setup();
    boardApi.move.mockResolvedValue(moved('a', 'screen'));
    const after = makeBoard();
    after.stages[0].count = 1;
    after.stages[1].count = 2;
    after.cards[0] = card('a', 'Nimal Perera', 'screen', { version: 3 });
    await renderBoard();
    boardApi.board.mockResolvedValue(after);

    await moveWithKeyboard(user, 'Nimal Perera', 'AI Screening');

    expect(boardApi.move).toHaveBeenCalledWith('a', 'screen', 2, {});
    await waitFor(() => expect(within(column('screen')).getByText('Nimal Perera')).toBeVisible());
    expect(within(column('applied')).queryByText('Nimal Perera')).not.toBeInTheDocument();
    expect(within(column('screen')).getByLabelText('2 candidates')).toBeVisible();
    expect(await screen.findByText('Moved Nimal Perera to AI Screening.')).toBeVisible();
    // The board is read again for what the answer doesn't carry.
    await waitFor(() => expect(boardApi.board).toHaveBeenCalledTimes(2));
  });

  it('moves a candidate by dragging the card to another column', async () => {
    layOutColumns();
    boardApi.move.mockReturnValue(new Promise(() => {}));
    await renderBoard();

    await drag('Nimal Perera', 1);

    expect(boardApi.move).toHaveBeenCalledTimes(1);
    expect(boardApi.move).toHaveBeenCalledWith('a', 'screen', 2, {});
    // On its new column at once, before the server answers.
    expect(within(column('screen')).getByText('Nimal Perera')).toBeVisible();
  });

  it('does nothing when a card is dropped back on its own column', async () => {
    layOutColumns();
    await renderBoard();
    await drag('Nimal Perera', 0);
    expect(boardApi.move).not.toHaveBeenCalled();
    expect(within(column('applied')).getByText('Nimal Perera')).toBeVisible();
  });

  it('puts a dragged card back when the move fails', async () => {
    layOutColumns();
    boardApi.move.mockRejectedValue(axiosError(500, { message: 'The candidate could not be moved.' }));
    await renderBoard();

    await drag('Nimal Perera', 1);

    expect(await screen.findByText('The candidate could not be moved.')).toBeVisible();
    expect(boardApi.move).toHaveBeenCalledTimes(1);
    expect(within(column('applied')).getByText('Nimal Perera')).toBeVisible();
    expect(within(column('screen')).queryByText('Nimal Perera')).not.toBeInTheDocument();
  });

  it('shows the latest board when someone else changed the candidate first', async () => {
    const user = userEvent.setup();
    boardApi.move.mockRejectedValue(axiosError(409, { code: 'CONCURRENT_UPDATE' }));
    await renderBoard();
    await moveWithKeyboard(user, 'Nimal Perera', 'AI Screening');
    expect(await screen.findByText(/Someone else updated this candidate/)).toBeVisible();
    await waitFor(() => expect(boardApi.board).toHaveBeenCalledTimes(2));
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
    boardApi.move.mockRejectedValueOnce(scorecardRequired());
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
    boardApi.move.mockResolvedValueOnce(moved('c', 'tech'));
    const after = makeBoard();
    after.cards[2] = card('c', 'Kamal Fernando', 'tech', { version: 3 });
    boardApi.board.mockResolvedValue(after);
    await user.click(screen.getByRole('button', { name: 'Move Kamal Fernando to Technical Interview' }));
    expect(boardApi.move).toHaveBeenLastCalledWith('c', 'tech', 2, {});
    await waitFor(() => expect(within(column('tech')).getByText('Kamal Fernando')).toBeVisible());
  });

  it('tells someone who may not define scorecards who to ask', async () => {
    // May move candidates, but not change a vacancy's set-up.
    setAuth({ user: makeUser({ role: 'CUSTOM', permissions: ['applications.view.all', 'applications.manage'] }) });
    const user = userEvent.setup();
    boardApi.move.mockRejectedValueOnce(scorecardRequired());
    await renderBoard();

    await moveWithKeyboard(user, 'Kamal Fernando', 'Technical Interview');

    expect(await screen.findByText(/Ask someone who manages vacancies or schedules interviews to define one/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Define Interview Scorecard' })).not.toBeInTheDocument();
  });

  it('offers the scorecard when "Send to interview" is refused for want of one', async () => {
    const user = userEvent.setup();
    const review = moved('c', 'screen', 2);
    review.candidate.name = 'Kamal Fernando';
    review.application.reviewStatus = 'MANUAL_REVIEW';
    applicants.review.mockResolvedValue(review);
    applicants.advanceToInterview.mockRejectedValue(scorecardRequired());
    await renderBoard('&applicant=c');

    await user.click(await screen.findByRole('button', { name: /Send to interview/ }));
    const dialog = await screen.findByRole('alertdialog', { name: /Send to the interview stage/ });
    await user.click(within(dialog).getByRole('button', { name: 'Send to interview' }));

    expect(await screen.findByRole('button', { name: 'Define Interview Scorecard' })).toBeVisible();
    expect(screen.getByText(/Kamal Fernando was not moved/)).toBeVisible();
  });

  it('opens a candidate’s stage history from a Kanban card', async () => {
    const user = userEvent.setup();
    applicants.history.mockResolvedValue([
      {
        type: 'SUBMITTED',
        at: '2026-12-01T09:00:00Z',
        fromStage: null,
        toStage: 'Applied',
        fromReviewStatus: null,
        toReviewStatus: 'PENDING_SCREENING',
        actorName: null,
        reason: null,
        score: null,
        origin: 'SYSTEM',
      },
    ]);
    await renderBoard();

    await user.click(screen.getByRole('button', { name: 'View stage history for Nimal Perera' }));

    const panel = await screen.findByRole('dialog');
    expect(await within(panel).findByText('Applied')).toBeVisible();
    expect(within(panel).getByText(/· System/)).toBeVisible();
    expect(applicants.history).toHaveBeenCalledWith('a', expect.any(AbortSignal));
  });

  it('shows no move controls to someone who may not move candidates', async () => {
    setAuth({ user: makeUser({ role: 'INTERVIEWER' }) });
    await renderBoard();

    expect(screen.getByText('Nimal Perera')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Move .* to another stage$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Drag / })).not.toBeInTheDocument();
    expect(screen.getByText(/You can view this pipeline/)).toBeVisible();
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
