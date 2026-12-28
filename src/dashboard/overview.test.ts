import { describe, expect, it } from 'vitest';
import { activityText, notCountedSentence, overviewKind, stageBars } from './overview';

const scope = (allJobs: boolean, allApplicants: boolean) => ({ allJobs, allApplicants });
const jobs = (total: number) => ({ open: 0, drafts: 0, total });

describe('overviewKind', () => {
  it.each([
    ['a company with no job at all', scope(true, true), jobs(0), 'new-company'],
    ['a company with only a draft', scope(true, true), jobs(1), 'figures'],
    ['a member on no job', scope(false, false), jobs(0), 'no-jobs'],
    ['a member on one job', scope(false, false), jobs(1), 'figures'],
    // Works on no job, but the applicant figures are still the whole company's.
    ['a member who sees every applicant', scope(false, true), jobs(0), 'figures'],
  ] as const)('%s', (_, s, j, kind) => {
    expect(overviewKind({ scope: s, jobs: j })).toBe(kind);
  });
});

describe('stageBars', () => {
  it('measures each bar against the fullest stage, and its share against everyone', () => {
    const bars = stageBars([
      { type: 'POST_APPLICATION', count: 5 },
      { type: 'SCREENING', count: 0 },
      { type: 'INTERVIEW', count: 10 },
      { type: 'ONBOARD', count: 5 },
    ]);
    expect(bars.map(({ label, width, share }) => [label, width, share])).toEqual([
      ['Applied', 50, 25],
      ['Screening', 0, 0],
      ['Interview', 100, 50],
      ['Onboarding', 50, 25],
    ]);
  });

  it('never divides by zero', () => {
    expect(stageBars([{ type: 'SCREENING', count: 0 }])[0]).toMatchObject({ width: 0, share: 0 });
  });
});

describe('notCountedSentence', () => {
  it.each([
    [0, 0, null],
    [1, 0, '1 rejected applicant is not counted.'],
    [0, 3, '3 withdrawn applicants are not counted.'],
    [1, 1, '1 rejected and 1 withdrawn applicants are not counted.'],
  ])('%i rejected, %i withdrawn', (rejected, withdrawn, sentence) => {
    expect(notCountedSentence({ rejected, withdrawn })).toBe(sentence);
  });
});

describe('activityText', () => {
  const event = { toStage: null, toStatus: null, actorName: null, origin: 'SYSTEM' as const };

  it('says what the candidate did, naming nobody', () => {
    expect(activityText({ ...event, type: 'SUBMITTED' })).toBe('applied');
    expect(activityText({ ...event, type: 'WITHDRAWN' })).toBe('withdrew their application');
  });

  it('names the stage and the member who moved them', () => {
    expect(
      activityText({
        ...event,
        type: 'STAGE_CHANGED',
        toStage: 'Technical interview',
        actorName: 'Kasun Perera',
        origin: 'MANUAL',
      }),
    ).toBe('was moved to Technical interview by Kasun Perera');
  });

  it('says so when the member has left the company', () => {
    expect(activityText({ ...event, type: 'REJECTED', origin: 'MANUAL' })).toBe('was rejected by a former member');
  });

  it('tells an interview result apart from a rejection it caused', () => {
    expect(activityText({ ...event, type: 'INTERVIEW_RESULT' })).toBe('got an interview result');
    expect(activityText({ ...event, type: 'INTERVIEW_RESULT', toStatus: 'REJECTED' })).toBe(
      'was rejected after their interview',
    );
    expect(activityText({ ...event, type: 'INTERVIEW_RESULT', toStage: 'Technical interview' })).toBe(
      'received an interview result for Technical interview',
    );
  });

  it('puts a status change in words, even an unknown one', () => {
    expect(activityText({ ...event, type: 'STATUS_CHANGED', toStatus: 'IN_REVIEW' })).toBe('was marked as in review');
    expect(activityText({ ...event, type: 'STATUS_CHANGED', toStatus: 'NEW_ONE' })).toBe('had their status changed');
  });
});
