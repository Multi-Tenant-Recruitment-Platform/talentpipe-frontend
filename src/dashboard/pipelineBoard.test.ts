import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';
import type { ApplicantReview, BoardCard, PipelineBoard } from '../api/types';
import {
  applyMove,
  benchmarkFor,
  boardParams,
  boardSummary,
  cardsByStage,
  confirmMove,
  daysInStage,
  describeMoveError,
  filterJobs,
  filterStageCards,
  formatDaysInStage,
  hireChange,
  inactiveByStage,
  inactiveCards,
  interviewRound,
  isStale,
  leftProcessText,
  markScorecardDefined,
  needsScorecard,
  overviewParams,
  parsePipelineView,
  parseStageQuery,
  replaceCard,
  sortStageCards,
  stageGuide,
  stageRule,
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

describe('pipeline board rules', () => {
  it('puts each active card in its stage, and each rejected one in the stage where it stopped', () => {
    const columns = cardsByStage(board);
    expect(columns.get('applied')?.map((c) => c.applicationId)).toEqual(['a', 'b']);
    expect(columns.get('screen')?.map((c) => c.applicationId)).toEqual(['c']);
    expect(columns.get('tech')).toEqual([]);

    const left = inactiveByStage(board);
    expect(left.get('screen')?.map((c) => c.applicationId)).toEqual(['x']);
    expect(left.get('applied')).toEqual([]);
  });

  it('says how many left the process, and how', () => {
    expect(leftProcessText([{ reviewStatus: 'REJECTED' }, { reviewStatus: 'REJECTED' }])).toBe('2 rejected');
    expect(leftProcessText([{ reviewStatus: 'REJECTED' }, { reviewStatus: 'WITHDRAWN' }])).toBe('1 rejected · 1 withdrawn');
    expect(leftProcessText([])).toBeNull();
  });

  it('knows which interview round still needs a scorecard, until one is saved', () => {
    expect(board.stages.filter(needsScorecard).map((s) => s.id)).toEqual(['tech']);
    expect(markScorecardDefined(board, 'tech').stages.filter(needsScorecard)).toEqual([]);
  });

  it('sums the header numbers from the stages, leaving out who left the process', () => {
    expect(boardSummary(board)).toEqual({ active: 3, needReview: 0, interviewing: 0, hired: 0 });
    const withHire = { ...board, stages: board.stages.map((s) => (s.type === 'ONBOARD' ? { ...s, count: 2 } : s)) };
    expect(boardSummary(withHire)).toMatchObject({ active: 3, hired: 2 });
  });

  it('says how candidates leave each stage, by the server’s rules', () => {
    const thresholds = { auto: 80, manual: 50, fromPipeline: true };
    expect(stageGuide({ type: 'SCREENING' }, { thresholds, benchmark: null })).toBe(
      'A score of 80 or more is a strong match, 50–79 a possible one. The score is advice: a recruiter sends each candidate on or rejects them.',
    );
    expect(stageGuide({ type: 'SCREENING' }, { thresholds: { ...thresholds, fromPipeline: false }, benchmark: null })).toBeNull();
    expect(stageGuide({ type: 'INTERVIEW' }, { thresholds, benchmark: 60 })).toBe(
      'Passing this round takes an interview score of 60 / 100 or more.',
    );
    expect(stageGuide({ type: 'INTERVIEW' }, { thresholds, benchmark: null })).toBeNull();
    expect(stageGuide({ type: 'POST_APPLICATION' }, { thresholds, benchmark: null })).toMatch(/New applications start here/);
    expect(stageGuide({ type: 'ONBOARD' }, { thresholds, benchmark: null })).toMatch(/marks them as hired/);
  });
});

describe('hires', () => {
  const NOW = Date.parse('2026-12-28T10:00:00Z');

  it('knows which moves make a hire, undo one, or neither', () => {
    expect(hireChange(card('a', 'tech'), 'hired', board.stages)).toBe('hire');
    expect(hireChange(card('a', 'applied'), 'tech', board.stages)).toBeNull();
    const hired = card('h', 'hired', { reviewStatus: 'HIRED' });
    expect(hireChange(hired, 'tech', board.stages)).toBe('undo');
    expect(hireChange(hired, 'hired', board.stages)).toBeNull();
  });

  it('never flags someone hired as waiting too long', () => {
    const stageEnteredAt = '2026-11-01T09:00:00Z';
    expect(isStale(card('a', 'tech', { stageEnteredAt }), NOW)).toBe(true);
    expect(isStale(card('h', 'hired', { stageEnteredAt, reviewStatus: 'HIRED' }), NOW)).toBe(false);
    expect(isStale(card('a', 'tech', { stageEnteredAt: '2026-12-27T09:00:00Z' }), NOW)).toBe(false);
  });
});

describe('moving a candidate', () => {
  const failed = (status: number, data: object = {}) =>
    new AxiosError('failed', String(status), undefined, undefined, { status, data } as AxiosResponse);

  it('moves the card and recounts both stages, leaving the original board alone', () => {
    const moved = applyMove(board, 'a', 'tech', '2026-12-17T10:00:00Z');
    expect(moved.stages.map((s) => s.count)).toEqual([1, 1, 1, 0]);
    expect(cardsByStage(moved).get('tech')?.map((c) => c.applicationId)).toEqual(['a']);
    expect(moved.cards[0].stageEnteredAt).toBe('2026-12-17T10:00:00Z');
    expect(board.cards[0].stageId).toBe('applied');
    expect(inactiveCards(moved).map((c) => c.applicationId)).toEqual(['x']);
  });

  it('puts the card back exactly as it was', () => {
    expect(replaceCard(applyMove(board, 'a', 'tech'), board.cards[0])).toEqual(board);
  });

  it('takes the new version, stage and statuses from the application the server answers with', () => {
    const review = {
      application: { id: 'a', version: 3, reviewStatus: 'ADVANCED_BY_RECRUITER', status: 'SHORTLISTED' },
      currentStageId: 'hired',
    } as ApplicantReview;
    const next = confirmMove(board, review);
    expect(next.cards[0]).toMatchObject({
      candidateName: 'Candidate a',
      stageId: 'hired',
      version: 3,
      reviewStatus: 'ADVANCED_BY_RECRUITER',
      status: 'SHORTLISTED',
    });
    expect(next.stages.map((s) => s.count)).toEqual([1, 1, 0, 1]);
  });

  it('reads why a move was refused', () => {
    expect(describeMoveError(failed(422, { code: 'SCORECARD_REQUIRED', details: { stageId: 'tech' } }))).toEqual({
      kind: 'scorecard',
      stageId: 'tech',
    });
    expect(describeMoveError(failed(409, { code: 'CONCURRENT_UPDATE' })).kind).toBe('stale');
    expect(describeMoveError(failed(422, { code: 'BUSINESS_RULE', message: "Can't move that one." }))).toEqual({
      kind: 'error',
      message: "Can't move that one.",
    });
    expect(describeMoveError(new AxiosError('offline'))).toMatchObject({ kind: 'error' });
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
  });

  it('sums a stage: how many, how many need review, the average score', () => {
    expect(
      stageStats([
        card('a', 's', { score: 90, reviewStatus: 'MANUAL_REVIEW' }),
        card('b', 's', { score: 71 }),
        card('c', 's', { score: null, reviewStatus: 'PENDING_SCREENING' }),
      ]),
    ).toEqual({ count: 3, needReview: 2, averageScore: 81 });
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
      card('a', 's', { score: null, stageEnteredAt: null, candidateName: 'Cara' }),
      card('b', 's', { score: 90, stageEnteredAt: new Date(NOW - 2 * DAY).toISOString(), candidateName: 'Amal' }),
      card('c', 's', { score: 70, stageEnteredAt: new Date(NOW - 9 * DAY).toISOString(), candidateName: 'Bimal', appliedAt: '2026-12-10T00:00:00Z' }),
    ];
    const ids = (sort: Parameters<typeof sortStageCards>[1]) => sortStageCards(cards, sort, NOW).map((c) => c.applicationId);
    expect(ids('score')).toEqual(['b', 'c', 'a']);
    expect(ids('days')).toEqual(['c', 'b', 'a']);
    expect(ids('newest')).toEqual(['c', 'a', 'b']);
    expect(ids('name')).toEqual(['b', 'c', 'a']);
  });

  it('keeps the view, the stage and the list query in the address', () => {
    const base = new URLSearchParams('jobId=j1&tab=pipeline&applicant=x');
    expect(parsePipelineView(base)).toEqual({ kind: 'overview' });
    const onBoard = boardParams(base);
    expect(onBoard.toString()).toBe('jobId=j1&tab=pipeline&view=board');
    expect(parsePipelineView(onBoard)).toEqual({ kind: 'board' });
    // Opening a stage leaves the board.
    expect(stageParams(onBoard, 'tech').toString()).toBe('jobId=j1&tab=pipeline&stage=tech');

    const inStage = stageParams(base, 'tech');
    expect(parsePipelineView(inStage)).toEqual({ kind: 'stage', stageId: 'tech' });
    // A stage opens clean: no open panel; the job and tab stay.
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

describe('what a stage asks, from the job’s pipeline', () => {
  const thresholds = { auto: 80, manual: 50, fromPipeline: true };
  const saved = [
    { id: 'tech', position: 2, benchmark: 60 },
    { id: 'team', position: 3, benchmark: null },
  ];

  it('finds a round’s benchmark by its id, or by its place when the id is unknown', () => {
    expect(benchmarkFor({ id: 'tech', position: 2, type: 'INTERVIEW' }, saved)).toBe(60);
    expect(benchmarkFor({ id: 'other', position: 2, type: 'INTERVIEW' }, saved)).toBe(60);
    expect(benchmarkFor({ id: 'team', position: 3, type: 'INTERVIEW' }, saved)).toBeNull();
    expect(benchmarkFor({ id: 'tech', position: 2, type: 'INTERVIEW' }, null)).toBeNull();
    expect(benchmarkFor({ id: 'tech', position: 2, type: 'SCREENING' }, saved)).toBeNull();
  });

  it('says the screening thresholds on the screening stage and the benchmark on a round', () => {
    expect(stageRule({ type: 'SCREENING' }, { thresholds, benchmark: null })).toEqual({
      text: 'Strong match ≥ 80 · Possible match ≥ 50',
      lines: ['Strong match ≥ 80', 'Possible match ≥ 50'],
      spoken: 'strong match from 80, possible match from 50',
    });
    expect(stageRule({ type: 'INTERVIEW' }, { thresholds, benchmark: 60 })).toEqual({
      text: 'Benchmark 60 / 100',
      lines: ['Benchmark 60 / 100'],
      spoken: 'benchmark 60 out of 100',
    });
    // Nothing known, nothing said; the first and last stages ask nothing.
    expect(stageRule({ type: 'INTERVIEW' }, { thresholds, benchmark: null })).toBeNull();
    expect(stageRule({ type: 'SCREENING' }, { thresholds: { ...thresholds, fromPipeline: false }, benchmark: null })).toBeNull();
    expect(stageRule({ type: 'POST_APPLICATION' }, { thresholds, benchmark: null })).toBeNull();
    expect(stageRule({ type: 'ONBOARD' }, { thresholds, benchmark: null })).toBeNull();
  });
});

describe('searching jobs', () => {
  const jobs = [
    { title: 'Backend Engineer', department: 'Engineering', location: 'Colombo' },
    { title: 'Product Designer', department: 'Design', location: 'Kandy' },
  ];

  it('matches the title, department or location, ignoring case and spaces', () => {
    expect(filterJobs(jobs, '  ')).toEqual(jobs);
    expect(filterJobs(jobs, 'backend').map((j) => j.title)).toEqual(['Backend Engineer']);
    expect(filterJobs(jobs, 'DESIGN').map((j) => j.title)).toEqual(['Product Designer']);
    expect(filterJobs(jobs, ' kandy ').map((j) => j.title)).toEqual(['Product Designer']);
    expect(filterJobs(jobs, 'nurse')).toEqual([]);
  });
});
