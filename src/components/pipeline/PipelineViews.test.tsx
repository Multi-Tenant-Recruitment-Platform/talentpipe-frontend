import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardCard, PipelineBoard as PipelineBoardData } from '../../api/types';
import { BOARD_POLL_INTERVAL_MS } from '../../dashboard/usePipelineBoard';
import { authContextMock, makeUser, setAuth } from '../../test/authHarness';

/**
 * The pipeline's Stage overview and one stage's details, against mocked board,
 * job and applicants APIs: what the overview says about each stage, how a stage is
 * opened and left, how its list is searched and sorted, where rejected
 * candidates show, and moving someone from the list. The Kanban board has its
 * own tests.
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
const jobs = vi.hoisted(() => ({ get: vi.fn(), stages: vi.fn(), interviewPanels: vi.fn() }));
vi.mock('../../api/jobs', () => ({ jobsApi: jobs }));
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

/** The board with two people who left the process at the screening stage. */
function withLeft() {
  const base = makeBoard();
  return makeBoard({
    cards: [
      ...base.cards,
      card('r', 'Ruwan Silva', 'screen', { reviewStatus: 'REJECTED', score: 31 }),
      card('w', 'Dilan Perera', 'screen', { reviewStatus: 'WITHDRAWN', score: 12 }),
    ],
    inactiveCount: 2,
  });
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

/** The job as saved from its template: the template's name and each round's benchmark. */
function savedJob() {
  return {
    id: 'job-1',
    pipelineTemplateId: 'tpl-1',
    pipelineTemplateName: 'Engineering hiring',
    stages: [
      { id: 'applied', jobId: 'job-1', position: 0, stageType: 'POST_APPLICATION', name: 'Applied', benchmark: null },
      { id: 'screen', jobId: 'job-1', position: 1, stageType: 'SCREENING', name: 'AI Screening', benchmark: null },
      { id: 'tech', jobId: 'job-1', position: 2, stageType: 'INTERVIEW', name: 'Technical Interview', benchmark: 60 },
      { id: 'panel', jobId: 'job-1', position: 3, stageType: 'INTERVIEW', name: 'Panel Interview', benchmark: 70 },
    ],
  };
}

let restoreScreen: () => void = () => {};

beforeEach(() => {
  vi.clearAllMocks();
  setAuth({ user: makeUser({ role: 'COMPANY_ADMIN' }), initializing: false });
  boardApi.board.mockResolvedValue(makeBoard());
  jobs.get.mockResolvedValue(savedJob());
  jobs.interviewPanels.mockResolvedValue([]);
  applicants.summary.mockResolvedValue({ counts: {}, lastChangedAt: '2026-12-01T10:00:00Z' });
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
    {
      type: 'STAGE_CHANGED',
      at: '2026-12-02T09:00:00Z',
      fromStage: 'Speaking',
      toStage: 'Technical Interview',
      fromReviewStatus: 'AUTO_ADVANCED',
      toReviewStatus: 'ADVANCED_BY_RECRUITER',
      actorName: 'Ada Lovelace',
      reason: null,
      score: null,
      origin: 'MANUAL',
    },
  ]);
  restoreScreen = wideScreen();
});

afterEach(() => {
  cleanup();
  restoreScreen();
});

describe('stage overview', () => {
  it('is the default view: the job’s own pipeline, each stage with its kind, count, round and scorecard', async () => {
    await renderAt('jobId=job-1');

    expect(screen.getByRole('radio', { name: 'Stage overview' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Kanban board' })).not.toBeChecked();

    const screening = screen.getByTestId('stage-card-screen');
    expect(within(screening).getByRole('heading', { name: 'AI Screening' })).toBeVisible();
    expect(within(screening).getByText('3')).toBeVisible();
    expect(within(screening).getByText(/1 need review/)).toBeVisible();

    const tech = screen.getByTestId('stage-card-tech');
    expect(within(tech).getByText('· Round 1')).toBeVisible();
    expect(within(tech).getByText('No scorecard')).toBeVisible();
    expect(within(screen.getByTestId('stage-card-panel')).getByText('Scorecard ready')).toBeVisible();

    const summary = screen.getByTestId('pipeline-summary');
    expect(within(summary).getByText('Active candidates')).toBeVisible();
    expect(within(summary).getByText('Need review')).toBeVisible();
    expect(screen.queryByTestId('stage-card-inactive')).not.toBeInTheDocument();
  });

  it('draws the pipeline from the job’s template: its name, the stages in order, and what each stage asks', async () => {
    await renderAt('jobId=job-1');

    expect(await screen.findByRole('heading', { name: 'Hiring pipeline: Engineering hiring' })).toBeVisible();
    expect(screen.getByText(/4 stages · 2 interview rounds/)).toBeVisible();
    expect(screen.getByRole('link', { name: /View template/ })).toHaveAttribute('href', '/dashboard/pipeline-templates/tpl-1');

    const flow = screen.getByTestId('pipeline-flow');
    expect(within(flow).getAllByRole('listitem').map((item) => within(item).getByRole('heading').textContent)).toEqual([
      'Applied',
      'AI Screening',
      'Technical Interview',
      'Panel Interview',
    ]);
    expect(within(screen.getByTestId('stage-card-screen')).getByTestId('stage-rule')).toHaveTextContent('Auto-advance ≥ 80Manual review ≥ 70');
    expect(within(screen.getByTestId('stage-card-tech')).getByText('Benchmark 60 / 100')).toBeVisible();
    expect(within(screen.getByTestId('stage-card-panel')).getByText('Benchmark 70 / 100')).toBeVisible();
    expect(within(screen.getByTestId('stage-card-applied')).queryByTestId('stage-rule')).not.toBeInTheDocument();

    // The same, in words, as each stage's link text.
    expect(
      screen.getByRole('link', {
        name: 'Technical Interview, Interview round 1, step 3 of 4, 0 candidates, benchmark 60 out of 100, scorecard missing',
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', {
        name: 'AI Screening, Screening, step 2 of 4, 3 candidates, 1 need review, auto-advance at 80, manual review at 70',
      }),
    ).toBeVisible();
  });

  it('still shows the pipeline when the job’s template details can’t be read', async () => {
    jobs.get.mockRejectedValue(axiosError(500));
    await renderAt('jobId=job-1');

    expect(screen.getByRole('heading', { name: 'Hiring pipeline' })).toBeVisible();
    expect(screen.queryByRole('link', { name: /View template/ })).not.toBeInTheDocument();
    // The board's own thresholds still show; the benchmarks only the job knows don't.
    expect(within(screen.getByTestId('stage-card-screen')).getByTestId('stage-rule')).toHaveTextContent('Auto-advance ≥ 80Manual review ≥ 70');
    expect(screen.queryByText(/Benchmark/)).not.toBeInTheDocument();
    expect(screen.getByTestId('stage-card-tech')).toBeVisible();
  });

  it('links to the template only for someone who may read templates', async () => {
    setAuth({ user: makeUser({ role: 'INTERVIEWER' }) });
    await renderAt('jobId=job-1');
    expect(await screen.findByRole('heading', { name: 'Hiring pipeline: Engineering hiring' })).toBeVisible();
    expect(screen.queryByRole('link', { name: /View template/ })).not.toBeInTheDocument();
  });

  it('counts the rejected and withdrawn on the stage where they stopped, not in a list of their own', async () => {
    boardApi.board.mockResolvedValue(withLeft());
    await renderAt('jobId=job-1');

    expect(boardApi.board).toHaveBeenCalledWith('job-1', { includeInactive: true }, expect.anything());
    expect(within(screen.getByTestId('stage-card-screen')).getByTestId('stage-left-count')).toHaveTextContent(
      '1 rejected · 1 withdrawn',
    );
    expect(within(screen.getByTestId('stage-card-applied')).queryByTestId('stage-left-count')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stage-card-inactive')).not.toBeInTheDocument();
    expect(screen.queryByText(/Rejected & withdrawn \(/)).not.toBeInTheDocument();
    // Still 3 in the stage: those who left aren't counted with them.
    expect(within(screen.getByTestId('stage-card-screen')).getByText('3')).toBeVisible();
  });

  it('opens a stage, and leads back to the overview', async () => {
    const user = userEvent.setup();
    await renderAt('jobId=job-1&q=old');

    await user.click(screen.getByTestId('stage-card-screen'));

    // The stage opens clean: the job stays, nothing from an old link comes along.
    expect(address().toString()).toBe('jobId=job-1&stage=screen');
    expect(await screen.findByRole('heading', { name: 'AI Screening', level: 2 })).toBeVisible();
    expect(screen.getByText('Backend Engineer')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Next stage: Technical Interview' })).toBeVisible();

    await user.click(screen.getByRole('link', { name: 'All stages' }));
    expect(address().get('stage')).toBeNull();
    expect(screen.getByTestId('stage-card-screen')).toBeVisible();
  });
});

describe('switching views', () => {
  it('opens the Kanban board and comes back, keeping the job in the address', async () => {
    const user = userEvent.setup();
    await renderAt('jobId=job-1');

    await user.click(screen.getByText('Kanban board'));
    expect(address().toString()).toBe('jobId=job-1&view=board');
    expect(screen.getByRole('region', { name: 'Pipeline board' })).toBeVisible();

    await user.click(screen.getByText('Stage overview'));
    expect(address().toString()).toBe('jobId=job-1');
    expect(screen.getByTestId('stage-card-screen')).toBeVisible();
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

    await waitFor(() => expect(rowNames()).toEqual(['Sara Silva']), { timeout: 3000 });
    expect(address().get('q')).toBe('sara');
    expect(screen.getByText('Showing 1 of 3 candidates')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(rowNames()).toHaveLength(3), { timeout: 3000 });
    expect(address().get('q')).toBeNull();
  });

  it('turns the search off in blind mode', async () => {
    boardApi.board.mockResolvedValue(makeBoard({ blind: true }));
    await renderAt('jobId=job-1&stage=screen&q=sara');

    expect(screen.getByLabelText('Search candidates in this stage by name')).toBeDisabled();
    expect(rowNames()).toHaveLength(3);
  });

  it('lists those rejected or withdrawn at the stage in a section of their own, after the others', async () => {
    boardApi.board.mockResolvedValue(withLeft());
    await renderAt('jobId=job-1&stage=screen');

    const inStage = screen.getByRole('table', { name: 'Candidates in AI Screening' });
    expect(within(inStage).getAllByTestId('stage-row')).toHaveLength(3);
    const left = screen.getByTestId('stage-left');
    expect(within(left).getByRole('heading', { name: 'Rejected & withdrawn at this stage (2)' })).toBeVisible();
    const leftRows = within(screen.getByRole('table', { name: 'Rejected and withdrawn at AI Screening' })).getAllByTestId('stage-row');
    expect(leftRows.map((row) => within(row).getAllByText(/\w+ \w+/)[0].textContent)).toEqual(['Ruwan Silva', 'Dilan Perera']);
    expect(within(leftRows[0]).getByText('Rejected')).toBeVisible();
    expect(screen.getByText(/1 rejected · 1 withdrawn/)).toBeVisible();
  });

  it('searches the rejected and withdrawn too', async () => {
    const user = userEvent.setup();
    boardApi.board.mockResolvedValue(withLeft());
    await renderAt('jobId=job-1&stage=screen');

    await user.type(screen.getByLabelText('Search candidates in this stage by name'), 'ruwan');

    await waitFor(() => expect(screen.getByText('Showing 1 of 5 candidates')).toBeVisible(), { timeout: 3000 });
    expect(rowNames()).toEqual(['Ruwan Silva']);
    expect(screen.getByText('No candidates match these filters')).toBeVisible();
  });

  it('shows how candidates leave the stage', async () => {
    await renderAt('jobId=job-1&stage=screen');

    expect(screen.getByTestId('stage-guide')).toHaveTextContent(
      'A score of 80 or more moves on to interview automatically. 70–79 waits here for a decision in Applicants. Below 70 is rejected here.',
    );
    expect(await screen.findByRole('button', { name: "View Sara Silva's application" }, { timeout: 3000 })).toBeVisible();
  });

  it('opens a candidate’s stage history from their board card', async () => {
    const user = userEvent.setup();
    await renderAt('jobId=job-1&stage=screen');

    await user.click(screen.getByRole('button', { name: 'View stage history for Sara Silva' }));

    const panel = await screen.findByRole('dialog');
    expect(await within(panel).findByText('Moved stage')).toBeVisible();
    expect(within(panel).getByText(/· Manual/)).toBeVisible();
    expect(within(panel).getByText(/· Ada Lovelace/)).toBeVisible();
    expect(within(panel).getByText('Applied')).toBeVisible();
    expect(applicants.history).toHaveBeenCalledWith('b', expect.any(AbortSignal));
    expect(screen.getByText(/Stage history.*Sara Silva/)).toBeVisible();
  });

  it('moves a candidate from the list, and never someone out of the process', async () => {
    // The menu is mid-animation in jsdom, which never ends one, so its items look unclickable.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    boardApi.board.mockResolvedValue(withLeft());
    boardApi.move.mockReturnValue(new Promise(() => {}));
    await renderAt('jobId=job-1&stage=screen');
    expect(screen.queryByRole('button', { name: 'Move Ruwan Silva to another stage' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Move Sara Silva to another stage' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Panel Interview' }));

    expect(boardApi.move).toHaveBeenCalledTimes(1);
    expect(boardApi.move).toHaveBeenCalledWith('b', 'panel', 2);
    expect(rowNames()).not.toContain('Sara Silva');
  });

  it('shows no move controls to someone who may not move candidates', async () => {
    setAuth({ user: makeUser({ role: 'INTERVIEWER' }) });
    await renderAt('jobId=job-1&stage=screen');
    expect(rowNames()).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /^Move / })).not.toBeInTheDocument();
  });

  it('defines an interview round’s scorecard from its own page', async () => {
    const user = userEvent.setup();
    boardApi.scorecard.mockResolvedValue({ stageId: 'tech', stageName: 'Technical Interview', criteria: [] });
    boardApi.saveScorecard.mockResolvedValue({
      stageId: 'tech',
      stageName: 'Technical Interview',
      criteria: [{ id: 'k1', position: 0, name: 'Problem solving', guidance: null }],
    });
    await renderAt('jobId=job-1&stage=tech');
    expect(screen.getByText('No scorecard')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open in Applicants' })).toHaveAttribute(
      'href',
      '/dashboard/applicants/job-1',
    );

    await user.click(screen.getByRole('button', { name: 'Define scorecard' }));
    await user.type(await screen.findByLabelText('Name'), 'Problem solving');
    await user.click(screen.getByRole('button', { name: 'Save scorecard' }));

    expect(await screen.findByText(/Scorecard saved for/)).toHaveTextContent('Scorecard saved for Technical Interview.');
    expect(screen.getByText('Scorecard ready')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Edit scorecard' })).toBeVisible();
  });

  it('lets someone who only schedules interviews edit a round’s scorecard', async () => {
    setAuth({ user: makeUser({ role: 'CUSTOM', permissions: ['applications.view.all', 'interviews.schedule'] }) });
    await renderAt('jobId=job-1&stage=panel');
    expect(screen.getByRole('button', { name: 'Edit scorecard' })).toBeVisible();
  });

  it('shows an interviewer the round without the scorecard editor', async () => {
    setAuth({ user: makeUser({ role: 'INTERVIEWER' }) });
    await renderAt('jobId=job-1&stage=tech');

    expect(screen.getByRole('heading', { name: 'Technical Interview', level: 2 })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Define scorecard' })).not.toBeInTheDocument();
  });

  it('lists the stage as cards on a phone', async () => {
    restoreScreen();
    restoreScreen = () => {};
    await renderAt('jobId=job-1&stage=screen');

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(rowNames()).toEqual(['Kamal Fernando', 'Sara Silva', 'Amal Jayasuriya']);
    expect(screen.getByRole('button', { name: "Open Sara Silva's application" })).toBeVisible();
  });

  it('says so when the stage in the address is not in the pipeline', async () => {
    await renderAt('jobId=job-1&stage=gone');
    expect(screen.getByText("This stage isn't part of the pipeline anymore")).toBeVisible();
  });

  it('shows a round’s benchmark in its header', async () => {
    await renderAt('jobId=job-1&stage=tech');
    expect(await screen.findByText('Benchmark 60 / 100')).toBeVisible();
  });

  it('opens the scheduling form from an interview candidate on the pipeline board', async () => {
    const user = userEvent.setup();
    boardApi.board.mockResolvedValue(makeBoard({
      cards: [card('i', 'Interview Candidate', 'tech', { reviewStatus: 'ADVANCED_BY_RECRUITER' })],
    }));
    jobs.interviewPanels.mockResolvedValue([
      {
        stageId: 'tech',
        position: 2,
        name: 'Technical Interview',
        benchmark: 60,
        interviewerCount: 1,
        interviewers: [{ id: 'u-1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@acme.test', roleName: 'Owner', status: 'ACTIVE' }],
      },
    ]);
    await renderAt('jobId=job-1&stage=tech');

    await user.click(screen.getByRole('button', { name: 'Schedule interview for Interview Candidate' }));
    expect(await screen.findByText(/Interview with Interview Candidate/)).toBeVisible();
    expect(jobs.interviewPanels).toHaveBeenCalledWith('job-1');
  });
});

describe('keeping the pipeline current', () => {
  it('reloads only when the server says something changed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await renderAt('jobId=job-1');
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
    } finally {
      vi.useRealTimers();
    }
  });

  it('says so when the job is not the viewer’s to see', async () => {
    boardApi.board.mockRejectedValue(axiosError(404));
    await renderAt('jobId=job-1');
    expect(await screen.findByText("This job isn't available")).toBeVisible();
  });
});
