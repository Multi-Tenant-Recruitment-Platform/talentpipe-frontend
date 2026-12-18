import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';
import type { BoardCard, PipelineBoard } from '../api/types';
import {
  applyMove,
  boardParams,
  boardSummary,
  cardsByStage,
  daysInStage,
  describeMoveError,
  filterStageCards,
  firstInterviewStage,
  formatDaysInStage,
  inactiveCards,
  interviewRound,
  markScorecardDefined,
  needsScorecard,
  overviewParams,
  parsePipelineView,
  parseStageQuery,
  replaceCard,
  sortStageCards,
  stageParams,
  stageStats,
  writeStageQuery,
} from './pipelineBoard';

function card(applicationId: string, stageId: string, over: Partial<BoardCard> = {}): BoardCard {
  return {
    applicationId,
    candidateName: `Candidate ${applicationId}`,
    score: 80,
    scoreStatus: 'SCORED',
    reviewStatus: 'AUTO_ADVANCED',
    status: 'APPLIED',
    appliedAt: '2026-12-01T09:00:00Z',
    stageId,
    version: 0,
    ...over,
  };
}

const board: PipelineBoard = {
  jobId: 'job-1',
  blind: false,
  thresholds: { auto: 80, manual: 70, fromPipeline: true },
  lastChangedAt: '2026-12-01T10:00:00Z',
  stages: [
    { id: 'applied', name: 'Applied', type: 'POST_APPLICATION', position: 0, count: 2, scorecardDefined: null },
    { id: 'screen', name: 'AI Screening', type: 'SCREENING', position: 1, count: 1, scorecardDefined: null },
    { id: 'tech', name: 'Technical', type: 'INTERVIEW', position: 2, count: 0, scorecardDefined: false },
    { id: 'hired', name: 'Onboard', type: 'ONBOARD', position: 3, count: 0, scorecardDefined: null },
  ],
  cards: [
    card('a', 'applied'),
    card('b', 'applied'),
    card('c', 'screen'),
    card('x', 'screen', { reviewStatus: 'REJECTED' }),
  ],
  inactiveCount: 1,
};

function axiosError(status: number, data: object = {}) {
  return new AxiosError('failed', String(status), undefined, undefined, { status, data } as AxiosResponse);
}

describe('pipeline board rules', () => {
  it('puts each active card in its stage and keeps rejected ones apart', () => {
    const columns = cardsByStage(board);
    expect(columns.get('applied')?.map((c) => c.applicationId)).toEqual(['a', 'b']);
    expect(columns.get('screen')?.map((c) => c.applicationId)).toEqual(['c']);
    expect(columns.get('tech')).toEqual([]);
    expect(inactiveCards(board).map((c) => c.applicationId)).toEqual(['x']);
  });

  it('moves a card and recounts both columns, leaving the original board alone', () => {
    const moved = applyMove(board, 'a', 'tech');
    expect(moved.stages.map((s) => s.count)).toEqual([1, 1, 1, 0]);
    expect(cardsByStage(moved).get('tech')?.map((c) => c.applicationId)).toEqual(['a']);
    expect(board.cards[0].stageId).toBe('applied');
  });

  it('marks a moved card as having just entered its new stage', () => {
    const moved = applyMove(board, 'a', 'tech', '2026-12-17T10:00:00Z');
    expect(moved.cards.find((c) => c.applicationId === 'a')?.stageEnteredAt).toBe('2026-12-17T10:00:00Z');
  });

  it('takes the server copy of a card after a move', () => {
    const next = replaceCard(board, card('a', 'hired', { version: 3, reviewStatus: 'ADVANCED_BY_RECRUITER' }));
    expect(next.cards.find((c) => c.applicationId === 'a')).toMatchObject({ version: 3, stageId: 'hired' });
    expect(next.stages.find((s) => s.id === 'hired')?.count).toBe(1);
  });

  it('knows which interview round still needs a scorecard, until one is saved', () => {
    expect(board.stages.filter(needsScorecard).map((s) => s.id)).toEqual(['tech']);
    expect(markScorecardDefined(board, 'tech').stages.filter(needsScorecard)).toEqual([]);
  });

  it('sums the header numbers from the columns', () => {
    expect(boardSummary(applyMove(board, 'a', 'tech'))).toEqual({
      active: 3,
      needReview: 0,
      interviewing: 1,
      onboarded: 0,
    });
  });

  it('reads a missing scorecard from the error code and its details', () => {
    const err = axiosError(422, {
      code: 'SCORECARD_REQUIRED',
      message: 'Technical needs an interview scorecard',
      details: { stageId: 'tech', stageName: 'Technical' },
    });
    expect(describeMoveError(err)).toEqual({ kind: 'scorecard', stageId: 'tech', stageName: 'Technical' });
  });

  it('reads a stale board and other failures', () => {
    expect(describeMoveError(axiosError(409, { code: 'CONCURRENT_UPDATE' })).kind).toBe('stale');
    expect(describeMoveError(axiosError(422, { code: 'BUSINESS_RULE', message: "Can't move that one." }))).toEqual({
      kind: 'error',
      message: "Can't move that one.",
    });
    expect(describeMoveError(new AxiosError('offline')).kind).toBe('error');
  });
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-17T12:00:00Z');

describe('stage overview and stage list', () => {
  const rounds = [
    ...board.stages,
    { id: 'panel', name: 'Panel', type: 'INTERVIEW' as const, position: 3, count: 0, scorecardDefined: true },
  ];

  it('numbers interview rounds only when there are several', () => {
    expect(interviewRound(board.stages[2], board.stages)).toBeNull();
    expect(interviewRound(rounds[2], rounds)).toBe(1);
    expect(interviewRound(rounds[4], rounds)).toBe(2);
    expect(interviewRound(rounds[0], rounds)).toBeNull();
    expect(firstInterviewStage(rounds)?.id).toBe('tech');
  });

  it('sums a stage: how many, how many need review, the average score', () => {
    expect(
      stageStats([
        card('a', 's', { score: 90, reviewStatus: 'MANUAL_REVIEW' }),
        card('b', 's', { score: 71 }),
        card('c', 's', { score: null }),
      ]),
    ).toEqual({ count: 3, needReview: 1, averageScore: 81 });
    expect(stageStats([]).averageScore).toBeNull();
  });

  it('counts whole days in the stage, and nothing when the server has not said', () => {
    expect(daysInStage({ stageEnteredAt: new Date(NOW - 3.5 * DAY).toISOString() }, NOW)).toBe(3);
    expect(daysInStage({ stageEnteredAt: null }, NOW)).toBeNull();
    expect(daysInStage({}, NOW)).toBeNull();
    expect(daysInStage({ stageEnteredAt: 'not a date' }, NOW)).toBeNull();
    expect([0, 1, 12].map(formatDaysInStage)).toEqual(['Today', '1 day', '12 days']);
  });

  it('filters by name and review status, and ignores the name search in blind mode', () => {
    const cards = [
      card('a', 's', { candidateName: 'Nimal Perera', reviewStatus: 'MANUAL_REVIEW' }),
      card('b', 's', { candidateName: 'Sara Silva' }),
    ];
    expect(filterStageCards(cards, { q: 'nim', review: [] }, false).map((c) => c.applicationId)).toEqual(['a']);
    expect(filterStageCards(cards, { q: '', review: ['AUTO_ADVANCED'] }, false).map((c) => c.applicationId)).toEqual([
      'b',
    ]);
    expect(filterStageCards(cards, { q: 'nim', review: [] }, true)).toHaveLength(2);
  });

  it('sorts by each key, with missing values always last', () => {
    const cards = [
      card('a', 's', { score: null, semanticMatch: 40, stageEnteredAt: null, candidateName: 'Cara' }),
      card('b', 's', { score: 90, semanticMatch: null, stageEnteredAt: new Date(NOW - 2 * DAY).toISOString(), candidateName: 'Amal' }),
      card('c', 's', { score: 70, semanticMatch: 80, stageEnteredAt: new Date(NOW - 9 * DAY).toISOString(), candidateName: 'Bimal', appliedAt: '2026-12-10T00:00:00Z' }),
    ];
    const ids = (sort: Parameters<typeof sortStageCards>[1]) => sortStageCards(cards, sort, NOW).map((c) => c.applicationId);
    expect(ids('score')).toEqual(['b', 'c', 'a']);
    expect(ids('match')).toEqual(['c', 'a', 'b']);
    expect(ids('days')).toEqual(['c', 'b', 'a']);
    expect(ids('newest')).toEqual(['c', 'a', 'b']);
    expect(ids('name')).toEqual(['b', 'c', 'a']);
  });

  it('keeps the view, the stage and the list query in the address', () => {
    const base = new URLSearchParams('jobId=j1&tab=pipeline&applicant=x');
    expect(parsePipelineView(base)).toEqual({ kind: 'overview' });
    expect(parsePipelineView(boardParams(base))).toEqual({ kind: 'board' });

    const inStage = stageParams(boardParams(base), 'tech');
    expect(parsePipelineView(inStage)).toEqual({ kind: 'stage', stageId: 'tech' });
    // A stage opens clean: no board view, no open panel; the job and tab stay.
    expect(inStage.toString()).toBe('jobId=j1&tab=pipeline&stage=tech');

    const queried = writeStageQuery(inStage, { q: 'nim', review: ['MANUAL_REVIEW', 'AUTO_ADVANCED'], sort: 'days' });
    expect(parseStageQuery(queried)).toEqual({ q: 'nim', review: ['MANUAL_REVIEW', 'AUTO_ADVANCED'], sort: 'days' });
    // Defaults leave no trace, and anything unknown is ignored.
    expect(writeStageQuery(queried, { q: '', review: [], sort: 'score' }).toString()).toBe(inStage.toString());
    expect(parseStageQuery(new URLSearchParams('review=NOPE,MANUAL_REVIEW&sort=weird'))).toEqual({
      q: '',
      review: ['MANUAL_REVIEW'],
      sort: 'score',
    });
    expect(overviewParams(queried).toString()).toBe('jobId=j1&tab=pipeline');
  });
});
