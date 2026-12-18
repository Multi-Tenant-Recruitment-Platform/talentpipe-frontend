import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardCard, PipelineBoard as PipelineBoardData } from '../../api/types';
import { authContextMock, makeUser, setAuth } from '../../test/authHarness';

/**
 * The pipeline's Stage overview and one stage's details, against mocked board
 * and applicants APIs: what the overview says about each stage, how a stage is
 * opened and left, how its list is searched and sorted, and what can be done
 * to candidates from it — by whom.
 */

vi.mock('../../auth/AuthContext', () => authContextMock);
const boardApi = vi.hoisted(() => ({ board: vi.fn(), move: vi.fn(), scorecard: vi.fn(), saveScorecard: vi.fn() }));
vi.mock('../../api/pipelineBoard', () => ({ pipelineBoardApi: boardApi }));
const applicants = vi.hoisted(() => ({ summary: vi.fn(), review: vi.fn(), advanceToInterview: vi.fn() }));
vi.mock('../../api/applicants', () => ({ applicantsApi: applicants }));
const { PipelineBoard } = await import('./PipelineBoard');

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY - 60_000).toISOString();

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
      { id: 'applied', name: 'Applied', type: 'POST_APPLICATION', position: 0, count: 1, scorecardDefined: null },
      { id: 'screen', name: 'AI Screening', type: 'SCREENING', position: 1, count: 3, scorecardDefined: null },
      { id: 'tech', name: 'Technical Interview', type: 'INTERVIEW', position: 2, count: 0, scorecardDefined: false },
      { id: 'panel', name: 'Panel Interview', type: 'INTERVIEW', position: 3, count: 0, scorecardDefined: true },
    ],
    cards: [
      card('a', 'Nimal Perera', 'applied'),
      card('b', 'Sara Silva', 'screen', {
        reviewStatus: 'MANUAL_REVIEW',
        score: 74,
        semanticMatch: 81,
        stageEnteredAt: daysAgo(2),
      }),
      card('c', 'Kamal Fernando', 'screen', { score: 92, semanticMatch: null, stageEnteredAt: daysAgo(20) }),
      card('d', 'Amal Jayasuriya', 'screen', { score: 60, semanticMatch: 55, stageEnteredAt: null }),
    ],
    inactiveCount: 0,
    ...over,
  };
}

function axiosError(status: number, data: object = {}) {
  return new AxiosError('failed', String(status), undefined, undefined, { status, data } as AxiosResponse);
}

/** Shows the address the pipeline wrote, so a test can read it. */
function Address() {
  const { search } = useLocation();
  return <output data-testid="address">{search}</output>;
}

function address() {
  return new URLSearchParams(screen.getByTestId('address').textContent ?? '');
}

async function renderAt(search: string) {
  render(
    <MemoryRouter initialEntries={[`/dashboard/pipeline?${search}`]}>
      <PipelineBoard jobId="job-1" jobTitle="Backend Engineer" />
      <Address />
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByTestId('board-skeleton')).not.toBeInTheDocument());
}

/** Rows of the stage list, top to bottom, by candidate name. */
function rowNames() {
  return screen.getAllByTestId('stage-row').map((row) => within(row).getAllByText(/\w+ \w+/)[0].textContent);
}

/** A wide screen, so the stage list is a table (jsdom matches no media query at all by default). */
function wideScreen() {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({ ...original(query), matches: query.includes('min-width') })) as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

/** Opens a "Move to" menu and chooses a stage, from the keyboard only. */
async function chooseFromMenu(user: ReturnType<typeof userEvent.setup>, trigger: HTMLElement, stage: string) {
  trigger.focus();
  await user.keyboard('{Enter}');
  const item = await screen.findByRole('menuitem', { name: stage });
  // rc-menu reads the legacy `which` on Enter, which user-event leaves at 0 in jsdom.
  fireEvent.keyDown(item, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13 });
}

let restoreScreen: () => void = () => {};

beforeEach(() => {
  vi.clearAllMocks();
  setAuth({ user: makeUser({ role: 'COMPANY_ADMIN' }), initializing: false });
  boardApi.board.mockResolvedValue(makeBoard());
  applicants.summary.mockResolvedValue({ counts: {}, lastChangedAt: '2026-12-01T10:00:00Z' });
  restoreScreen = wideScreen();
});

afterEach(() => {
  cleanup();
  restoreScreen();
});

describe('stage overview', () => {
  it('is the default view: each stage as a card with its kind, count, round and scorecard', async () => {
    await renderAt('jobId=job-1');

    expect(screen.getByRole('radio', { name: 'Stage overview' })).toBeChecked();
    const screening = screen.getByTestId('stage-card-screen');
    expect(within(screening).getByRole('heading', { name: 'AI Screening' })).toBeVisible();
    expect(within(screening).getByText('3')).toBeVisible();
    expect(within(screening).getByText(/1 need review/)).toBeVisible();
    expect(within(screening).getByText('Step 2 of 4')).toBeVisible();

    const tech = screen.getByTestId('stage-card-tech');
    expect(within(tech).getByText('· Round 1')).toBeVisible();
    expect(within(tech).getByText('No scorecard')).toBeVisible();
    expect(within(screen.getByTestId('stage-card-panel')).getByText('Scorecard ready')).toBeVisible();
    expect(screen.getByRole('link', { name: /^Technical Interview, Interview round 1, 0 candidates, scorecard missing$/ })).toBeVisible();

    const summary = screen.getByTestId('pipeline-summary');
    expect(within(summary).getByText('Active candidates')).toBeVisible();
    expect(within(summary).getByText('Need review')).toBeVisible();
    expect(screen.queryByTestId('stage-card-inactive')).not.toBeInTheDocument();
  });

  it('offers the rejected and withdrawn list only when there is someone in it', async () => {
    boardApi.board.mockResolvedValue(makeBoard({ inactiveCount: 2 }));
    await renderAt('jobId=job-1');
    expect(screen.getByTestId('stage-card-inactive')).toHaveTextContent('Rejected & withdrawn (2)');
  });

  it('opens a stage, and leads back to the overview', async () => {
    const user = userEvent.setup();
    await renderAt('jobId=job-1&view=board&q=old');
    await user.click(screen.getByText('Stage overview'));

    await user.click(screen.getByTestId('stage-card-screen'));

    // The stage opens clean: the job stays, nothing from another view comes along.
    expect(address().toString()).toBe('jobId=job-1&stage=screen');
    expect(await screen.findByRole('heading', { name: 'AI Screening', level: 2 })).toBeVisible();
    expect(screen.getByText('Backend Engineer')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Next stage: Technical Interview' })).toBeVisible();

    await user.click(screen.getByRole('link', { name: 'All stages' }));
    expect(address().get('stage')).toBeNull();
    expect(screen.getByTestId('stage-card-screen')).toBeVisible();
  });

  it('switches to the Kanban board and back', async () => {
    const user = userEvent.setup();
    await renderAt('jobId=job-1');

    await user.click(screen.getByText('Kanban board'));
    expect(address().get('view')).toBe('board');
    expect(await screen.findByRole('region', { name: 'Pipeline board' })).toBeVisible();

    await user.click(screen.getByText('Stage overview'));
    expect(address().get('view')).toBeNull();
    expect(screen.getByTestId('stage-card-applied')).toBeVisible();
  });
});

describe('stage details', () => {
  it('lists the stage with AI score, semantic match and days in stage, best score first', async () => {
    await renderAt('jobId=job-1&stage=screen');

    expect(rowNames()).toEqual(['Kamal Fernando', 'Sara Silva', 'Amal Jayasuriya']);
    const [kamal, sara, amal] = screen.getAllByTestId('stage-row');
    expect(within(sara).getByText('81%')).toBeVisible();
    expect(within(sara).getByText('2 days')).toBeVisible();
    // Waiting long is flagged; what the server hasn't sent says so.
    expect(within(kamal).getByText('20 days')).toBeVisible();
    expect(within(kamal).getByText(', waiting a long time')).toBeInTheDocument();
    expect(within(kamal).getByText('Not available')).toBeInTheDocument();
    expect(within(amal).getByText('Not available')).toBeInTheDocument();
  });

  it('sorts as the address says, with unknown values last', async () => {
    await renderAt('jobId=job-1&stage=screen&sort=days');
    expect(rowNames()).toEqual(['Kamal Fernando', 'Sara Silva', 'Amal Jayasuriya']);

    cleanup();
    await renderAt('jobId=job-1&stage=screen&sort=match');
    expect(rowNames()).toEqual(['Sara Silva', 'Amal Jayasuriya', 'Kamal Fernando']);
  });

  it('searches by name, keeping the search in the address', async () => {
    const user = userEvent.setup();
    await renderAt('jobId=job-1&stage=screen');

    await user.type(screen.getByLabelText('Search candidates in this stage by name'), 'sara');

    await waitFor(() => expect(rowNames()).toEqual(['Sara Silva']));
    expect(address().get('q')).toBe('sara');
    expect(screen.getByText('Showing 1 of 3 candidates')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(rowNames()).toHaveLength(3));
    expect(address().get('q')).toBeNull();
  });

  it('turns the search off in blind mode', async () => {
    boardApi.board.mockResolvedValue(makeBoard({ blind: true }));
    await renderAt('jobId=job-1&stage=screen&q=sara');

    expect(screen.getByLabelText('Search candidates in this stage by name')).toBeDisabled();
    expect(rowNames()).toHaveLength(3);
  });

  it('moves a candidate from the list using only the keyboard', async () => {
    const user = userEvent.setup();
    boardApi.move.mockResolvedValue(card('c', 'Kamal Fernando', 'panel', { version: 3 }));
    await renderAt('jobId=job-1&stage=screen');

    await chooseFromMenu(
      user,
      screen.getByRole('button', { name: 'Move Kamal Fernando to another stage' }),
      'Panel Interview',
    );

    expect(boardApi.move).toHaveBeenCalledWith('c', 'panel', 2);
    await waitFor(() => expect(rowNames()).toEqual(['Sara Silva', 'Amal Jayasuriya']));
    expect(await screen.findByText('Moved Kamal Fernando to Panel Interview.')).toBeVisible();
  });

  it('puts a candidate back in the list when the move fails', async () => {
    const user = userEvent.setup();
    let fail!: (err: unknown) => void;
    boardApi.move.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    await renderAt('jobId=job-1&stage=screen');

    await chooseFromMenu(
      user,
      screen.getByRole('button', { name: 'Move Kamal Fernando to another stage' }),
      'Panel Interview',
    );
    await waitFor(() => expect(rowNames()).not.toContain('Kamal Fernando'));

    await act(async () => fail(axiosError(500, { message: 'The candidate could not be moved.' })));

    await waitFor(() => expect(rowNames()).toContain('Kamal Fernando'));
    expect(screen.getByText('The candidate could not be moved.')).toBeVisible();
  });

  it('moves several ticked candidates together', async () => {
    const user = userEvent.setup();
    boardApi.move.mockImplementation((id: string, stageId: string) =>
      Promise.resolve(card(id, id === 'c' ? 'Kamal Fernando' : 'Amal Jayasuriya', stageId, { version: 3 })),
    );
    await renderAt('jobId=job-1&stage=screen');

    await user.click(screen.getByRole('checkbox', { name: 'Select Kamal Fernando' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Amal Jayasuriya' }));
    const bar = screen.getByRole('region', { name: 'Selected candidates' });
    expect(within(bar).getByText('2 selected')).toBeVisible();

    await chooseFromMenu(
      user,
      within(bar).getByRole('button', { name: 'Move the selected candidates to another stage' }),
      'Panel Interview',
    );

    await waitFor(() => expect(boardApi.move).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Moved 2 candidates to Panel Interview.')).toBeVisible();
    expect(rowNames()).toEqual(['Sara Silva']);
  });

  it('sends a manual-review candidate to interview, as the applicant panel does', async () => {
    const user = userEvent.setup();
    boardApi.board.mockResolvedValue(
      makeBoard({
        stages: makeBoard().stages.map((s) => (s.id === 'tech' ? { ...s, scorecardDefined: true } : s)),
      }),
    );
    applicants.advanceToInterview.mockResolvedValue({});
    await renderAt('jobId=job-1&stage=screen');

    // Only the manual-review candidate gets the decision.
    expect(screen.queryByRole('button', { name: 'Send Kamal Fernando to interview' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send Sara Silva to interview' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Send to the interview stage?' });
    await user.click(within(dialog).getByRole('button', { name: 'Send to interview' }));

    expect(applicants.advanceToInterview).toHaveBeenCalledWith('b', 2);
    expect(await screen.findByText('Sara Silva was sent to Technical Interview.')).toBeVisible();
    await waitFor(() => expect(boardApi.board).toHaveBeenCalledTimes(2));
  });

  it('asks for a scorecard before sending to an interview round without one, then sends', async () => {
    const user = userEvent.setup();
    boardApi.scorecard.mockResolvedValue({ stageId: 'tech', stageName: 'Technical Interview', criteria: [] });
    boardApi.saveScorecard.mockResolvedValue({
      stageId: 'tech',
      stageName: 'Technical Interview',
      criteria: [{ id: 'k1', position: 0, name: 'Problem solving', guidance: null }],
    });
    await renderAt('jobId=job-1&stage=screen');

    await user.click(screen.getByRole('button', { name: 'Send Sara Silva to interview' }));

    // Said at once, without asking the server to do what it would refuse.
    expect(await screen.findByText(/Sara Silva stays where they are for now/)).toBeVisible();
    expect(applicants.advanceToInterview).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Define Interview Scorecard' }));
    await user.type(await screen.findByLabelText('Name'), 'Problem solving');
    await user.click(screen.getByRole('button', { name: 'Save scorecard' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Define Interview Scorecard' })).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: 'Send Sara Silva to interview now' }));
    expect(await screen.findByRole('alertdialog', { name: 'Send to the interview stage?' })).toBeVisible();
  });

  it('defines an interview round’s scorecard from its own page', async () => {
    await renderAt('jobId=job-1&stage=tech');
    expect(screen.getByRole('button', { name: 'Define scorecard' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open in Applicants' })).toHaveAttribute(
      'href',
      '/dashboard/applicants/job-1',
    );
  });

  it('shows an interviewer the list without any way to change it', async () => {
    setAuth({ user: makeUser({ role: 'INTERVIEWER' }) });
    await renderAt('jobId=job-1&stage=screen');

    expect(rowNames()).toHaveLength(3);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Move .* to another stage$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Send .* to interview$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: "View Sara Silva's application" })).toBeVisible();
  });

  it('lists the stage as cards on a phone', async () => {
    restoreScreen();
    restoreScreen = () => {};
    await renderAt('jobId=job-1&stage=screen');

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(rowNames()).toEqual(['Kamal Fernando', 'Sara Silva', 'Amal Jayasuriya']);
    expect(screen.getByRole('button', { name: 'Send Sara Silva to interview' })).toBeVisible();
  });

  it('says so when the stage in the address is not in the pipeline', async () => {
    await renderAt('jobId=job-1&stage=gone');
    expect(screen.getByText("This stage isn't part of the pipeline anymore")).toBeVisible();
  });
});
