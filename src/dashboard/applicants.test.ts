import { describe, expect, it } from 'vitest';
import type { ApplicantCounts, ApplicantReview } from '../api/types';
import {
  DEFAULT_QUERY,
  EMPTY_COUNTS,
  HISTORY_LABEL,
  REVIEW_STATUS,
  applicantPath,
  awaitsRecruiter,
  isAutomatedDecision,
  isDemoScore,
  matchBand,
  needReview,
  orderSentence,
  overrideTargetsFor,
  pipelineSteps,
  verdictSentence,
  newArrivals,
  parseApplicantQuery,
  scorePlaceholder,
  scoreTone,
  stageLabel,
  summaryChanged,
  thresholdsSentence,
  writeApplicantQuery,
} from './applicants';

const thresholds = { auto: 80, manual: 70, fromPipeline: true };
const counts = (over: Partial<ApplicantCounts> = {}): ApplicantCounts => ({ ...EMPTY_COUNTS, ...over });

describe('scoreTone', () => {
  it('follows the vacancy thresholds, a threshold itself counting as reached', () => {
    expect(scoreTone(80, thresholds)).toBe('success');
    expect(scoreTone(79, thresholds)).toBe('warning');
    expect(scoreTone(70, thresholds)).toBe('warning');
    expect(scoreTone(69, thresholds)).toBe('error');
  });
});

describe('scorePlaceholder', () => {
  it('says a match is coming only while the application waits for a decision', () => {
    expect(scorePlaceholder({ scoreStatus: 'PENDING', reviewStatus: 'PENDING_SCREENING' })).toBe('Match pending');
    expect(scorePlaceholder({ scoreStatus: 'PENDING', reviewStatus: 'MANUAL_REVIEW' })).toBe('Match pending');
    expect(scorePlaceholder({ scoreStatus: 'SCORING_FAILED', reviewStatus: 'MANUAL_REVIEW' })).toBe('Not scored');
    expect(scorePlaceholder({ scoreStatus: 'PENDING', reviewStatus: 'REJECTED' })).toBe('No score');
  });
});

describe('orderSentence', () => {
  it.each([
    ['default', 'Ranked by review status, then Semantic Match.'],
    ['score', 'Ranked by Semantic Match, highest first.'],
    ['appliedAt', 'Sorted by application date, newest first.'],
    ['name', 'Sorted by name, A to Z.'],
  ] as const)('says what the %s order is', (sort, sentence) => {
    expect(orderSentence(sort)).toBe(sentence);
  });

  it('does not claim a name order in blind mode, where the names are hidden', () => {
    expect(orderSentence('name', true)).toBe('Sorted by applicant number.');
    expect(orderSentence('score', true)).toBe('Ranked by Semantic Match, highest first.');
  });
});

describe('stageLabel', () => {
  it('names the pipeline stage, or where the review stands without a pipeline', () => {
    expect(stageLabel({ currentStage: { id: 's', name: 'Technical interview', type: 'INTERVIEW' }, reviewStatus: 'AUTO_ADVANCED' }))
      .toBe('Technical interview');
    expect(stageLabel({ currentStage: null, reviewStatus: 'PENDING_SCREENING' })).toBe('Applied');
    expect(stageLabel({ currentStage: null, reviewStatus: 'MANUAL_REVIEW' })).toBe('Screening');
    expect(stageLabel({ currentStage: null, reviewStatus: 'AUTO_ADVANCED' })).toBe('Interview');
  });
});

describe('awaitsRecruiter and needReview', () => {
  it('counts new applications and those sent back for review, nobody already decided on', () => {
    const waiting = (['PENDING_SCREENING', 'AUTO_ADVANCED', 'MANUAL_REVIEW', 'ADVANCED_BY_RECRUITER', 'REJECTED', 'WITHDRAWN'] as const)
      .filter(awaitsRecruiter);
    expect(waiting).toEqual(['PENDING_SCREENING', 'MANUAL_REVIEW']);
    expect(needReview(counts({ all: 9, pending: 3, manualReview: 2, rejected: 4 }))).toBe(5);
  });
});

describe('matchBand', () => {
  it('names the band, a threshold itself counting as reached', () => {
    expect([80, 79, 70, 69].map((score) => matchBand(score, thresholds))).toEqual([
      'Strong match',
      'Possible match',
      'Possible match',
      'Low match',
    ]);
  });
});

describe('thresholdsSentence', () => {
  it('never says that a score advances or rejects anyone', () => {
    expect(thresholdsSentence(thresholds)).toBe(
      'A score of 80 or more is a strong match, 70 or more a possible one. A recruiter decides every application.',
    );
  });

  it('says when the default thresholds apply because the vacancy has no pipeline', () => {
    expect(thresholdsSentence(thresholds)).not.toContain('default');
    expect(thresholdsSentence({ ...thresholds, fromPipeline: false })).toContain('default thresholds apply');
  });
});

describe('URL state', () => {
  it('reads the band, search, sort and 1-based page from the address bar', () => {
    expect(parseApplicantQuery(new URLSearchParams('band=manual&q=perera&sort=score&page=3'))).toEqual({
      band: 'manual',
      q: 'perera',
      sort: 'score',
      page: 2,
      size: DEFAULT_QUERY.size,
    });
  });

  it('ignores an unsupported sort value and falls back to default', () => {
    expect(parseApplicantQuery(new URLSearchParams('sort=semanticMatch')).sort).toBe('default');
  });

  it('falls back to the defaults for anything it does not know', () => {
    expect(parseApplicantQuery(new URLSearchParams('band=shortlisted&sort=salary&page=-4'))).toEqual(DEFAULT_QUERY);
  });

  it('writes only what differs from the default, and keeps the page’s other keys', () => {
    const written = writeApplicantQuery(new URLSearchParams('tab=advert'), { ...DEFAULT_QUERY, band: 'rejected' });
    expect(written.toString()).toBe('tab=advert&band=rejected');
    expect(writeApplicantQuery(written, DEFAULT_QUERY).toString()).toBe('tab=advert');
  });

  it('round-trips', () => {
    const query = { ...DEFAULT_QUERY, band: 'auto' as const, q: 'nimal', sort: 'name' as const, page: 4 };
    expect(parseApplicantQuery(writeApplicantQuery(new URLSearchParams(), query))).toEqual(query);
  });
});

describe('polling', () => {
  it('counts arrivals, never negative', () => {
    expect(newArrivals(counts({ all: 3 }), counts({ all: 5 }))).toBe(2);
    expect(newArrivals(counts({ all: 5 }), counts({ all: 4 }))).toBe(0);
    expect(newArrivals(null, counts({ all: 5 }))).toBe(0);
  });

  it('notices a change in any count or in the last-changed time', () => {
    const shown = { counts: counts({ all: 2, manualReview: 2 }), lastChangedAt: '2026-11-27T10:00:00Z' };
    expect(summaryChanged(shown, { ...shown })).toBe(false);
    expect(summaryChanged(shown, { ...shown, lastChangedAt: '2026-11-27T10:00:05Z' })).toBe(true);
    expect(summaryChanged(shown, { ...shown, counts: counts({ all: 2, manualReview: 1, rejected: 1 }) })).toBe(true);
  });
});

type Verdict = Parameters<typeof verdictSentence>[0];

function verdict(over: { overallScore?: number | null; status?: ApplicantReview['application']['reviewStatus']; outcome?: string | null; scoreStatus?: string } = {}): Verdict {
  const scored = over.overallScore !== null && over.overallScore !== undefined;
  return {
    thresholds,
    application: { reviewStatus: over.status ?? 'MANUAL_REVIEW' } as Verdict['application'],
    score:
      over.overallScore === undefined && over.scoreStatus === undefined
        ? null
        : ({
            status: over.scoreStatus ?? (scored ? 'SCORED' : 'SCORING_FAILED'),
            overallScore: over.overallScore ?? null,
            outcome: over.outcome ?? null,
            autoThresholdUsed: scored ? 80 : null,
            manualThresholdUsed: scored ? 70 : null,
          } as Verdict['score']),
  };
}

describe('verdictSentence', () => {
  it('says which band the score fell in, against the thresholds sent with it', () => {
    expect(verdictSentence(verdict({ overallScore: 85, status: 'AUTO_ADVANCED', outcome: 'AUTO_ADVANCED' })))
      .toBe('Scored 85, a strong match: at or above 80.');
    expect(verdictSentence(verdict({ overallScore: 74, status: 'PENDING_SCREENING', outcome: 'MANUAL_REVIEW' })))
      .toBe('Scored 74, a possible match: between 70 and 80. It is waiting for a recruiter to decide.');
  });

  it('never says the score decided: a low one still waits for a recruiter', () => {
    expect(verdictSentence(verdict({ overallScore: 40, status: 'PENDING_SCREENING', outcome: 'AUTO_REJECTED' })))
      .toBe('Scored 40, a low match: below 70. It is waiting for a recruiter to decide.');
  });

  it('says what a recruiter decided', () => {
    expect(verdictSentence(verdict({ overallScore: 54, status: 'ADVANCED_BY_RECRUITER', outcome: 'AUTO_REJECTED' })))
      .toMatch(/A recruiter has advanced them\.$/);
    expect(verdictSentence(verdict({ overallScore: 86, status: 'REJECTED', outcome: 'AUTO_ADVANCED' })))
      .toMatch(/The application was rejected\.$/);
  });

  it('explains a missing score without inventing one', () => {
    expect(verdictSentence(verdict({ status: 'PENDING_SCREENING' }))).toContain('no match score yet');
    expect(verdictSentence(verdict({ status: 'REJECTED' }))).toBe('There is no AI score for this application.');
    expect(verdictSentence(verdict({ overallScore: null, scoreStatus: 'SCORING_FAILED' }))).toContain("couldn't be scored");
    expect(verdictSentence(verdict({ overallScore: 90, status: 'WITHDRAWN' }))).toBe('The candidate withdrew this application.');
  });
});

describe('pipelineSteps', () => {
  const stages = [
    { id: 'onboard', name: 'Onboard', type: 'ONBOARD' as const, position: 3, benchmark: null },
    { id: 'applied', name: 'Applied', type: 'POST_APPLICATION' as const, position: 0, benchmark: null },
    { id: 'screen', name: 'Screening', type: 'SCREENING' as const, position: 1, benchmark: null },
    { id: 'interview', name: 'Technical interview', type: 'INTERVIEW' as const, position: 2, benchmark: 70 },
  ];
  const app = (reviewStatus: ApplicantReview['application']['reviewStatus']) =>
    ({ reviewStatus }) as ApplicantReview['application'];

  it('follows the vacancy pipeline in order, on the stage the applicant is in', () => {
    expect(pipelineSteps({ stages, currentStageId: 'screen', application: app('MANUAL_REVIEW') })).toEqual({
      titles: ['Applied', 'Screening', 'Technical interview', 'Onboard'],
      current: 1,
      status: 'process',
    });
  });

  it('marks a rejected application as stopped where it is, and onboarding as finished', () => {
    expect(pipelineSteps({ stages, currentStageId: 'screen', application: app('REJECTED') }).status).toBe('error');
    expect(pipelineSteps({ stages, currentStageId: 'onboard', application: app('ADVANCED_BY_RECRUITER') }).status).toBe('finish');
  });

  it('uses three plain steps for a vacancy without a pipeline, advanced ones at interview', () => {
    expect(pipelineSteps({ stages: [], currentStageId: null, application: app('PENDING_SCREENING') })).toEqual({
      titles: ['Applied', 'Screening', 'Interview'],
      current: 1,
      status: 'process',
    });
    expect(pipelineSteps({ stages: [], currentStageId: null, application: app('MANUAL_REVIEW') }).current).toBe(1);
    expect(pipelineSteps({ stages: [], currentStageId: null, application: app('AUTO_ADVANCED') }).current).toBe(2);
  });
});

describe('the panel helpers', () => {
  it('tells a stand-in score from an AI one', () => {
    expect(isDemoScore('stub-v1')).toBe(true);
    expect(isDemoScore('gemini-2.5')).toBe(false);
    expect(isDemoScore(null)).toBe(false);
  });

  it('keeps the list’s filters in an applicant’s address', () => {
    expect(applicantPath('v 1', 'a-2', '?band=manual')).toBe('/dashboard/applicants/v%201/a-2?band=manual');
  });

  it('handles UNSUPPORTED_CV, AUTO_REJECTED, DECISION_OVERRIDDEN, and override targets', () => {
    expect(scorePlaceholder({ scoreStatus: 'UNSUPPORTED_CV', reviewStatus: 'MANUAL_REVIEW' })).toBe('Unsupported CV');
    expect(REVIEW_STATUS.AUTO_REJECTED.label).toBe('Auto-rejected');
    expect(HISTORY_LABEL.DECISION_OVERRIDDEN.label).toBe('Decision overridden');
    expect(isAutomatedDecision('AUTO_REJECTED')).toBe(true);
    expect(isAutomatedDecision('AUTO_ADVANCED')).toBe(true);
    expect(isAutomatedDecision('MANUAL_REVIEW')).toBe(false);
    expect(isAutomatedDecision('REJECTED')).toBe(false);
    expect(overrideTargetsFor('AUTO_REJECTED')).toEqual([
      { value: 'ADVANCED_BY_RECRUITER', label: 'Move to Interview' },
    ]);
    expect(overrideTargetsFor('AUTO_ADVANCED')).toEqual([
      { value: 'MANUAL_REVIEW', label: 'Send to Manual Review' },
      { value: 'REJECTED', label: 'Reject application' },
    ]);
    expect(overrideTargetsFor('REJECTED')).toEqual([]);
  });
});
