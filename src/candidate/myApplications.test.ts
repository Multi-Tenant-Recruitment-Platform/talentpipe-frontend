import { describe, expect, it } from 'vitest';
import type { CandidateApplicationResponse, JobSummary } from '../api/types';
import { applicationProgress, applicationStatusMeta, inView, progressCounts, toAppliedJobs, viewCounts } from './myApplications';

function application(overrides: Partial<CandidateApplicationResponse> = {}): CandidateApplicationResponse {
  return {
    id: 'a-1',
    jobId: 'j-1',
    candidateId: 'c-1',
    tenantId: 't-1',
    jobTitle: 'Data Analyst',
    status: 'APPLIED',
    createdAt: '2026-10-01T10:00:00Z',
    updatedAt: '2026-10-01T10:00:00Z',
    withdrawnAt: null,
    ...overrides,
  };
}

const advert = (overrides: Partial<JobSummary> = {}): JobSummary => ({
  id: 'j-1',
  slug: 'data-analyst-lumora',
  title: 'Data Analyst',
  companyName: 'Lumora',
  companyLogoUrl: 'https://cdn.test/lumora.png',
  ...overrides,
});

describe('applicationStatusMeta', () => {
  it.each([
    ['IN_REVIEW', 'In review', 'primary'],
    ['SHORTLISTED', 'Shortlisted', 'highlight'],
    ['INTERVIEW', 'Interview', 'warning'],
    ['OFFERED', 'Offered', 'success'],
    ['HIRED', 'Hired', 'success'],
    ['REJECTED', 'Rejected', 'error'],
  ])('%s reads "%s" in its own colour', (status, label, colour) => {
    const meta = applicationStatusMeta(status);
    expect(meta.label).toBe(label);
    expect(meta.className).toContain(colour);
  });

  it('marks rejected and withdrawn as closed, the rest as active', () => {
    expect(applicationStatusMeta('REJECTED').closed).toBe(true);
    expect(applicationStatusMeta('WITHDRAWN').closed).toBe(true);
    expect(applicationStatusMeta('SHORTLISTED').closed).toBe(false);
  });

  it('names a status it does not know instead of hiding it', () => {
    expect(applicationStatusMeta('ON_HOLD')).toMatchObject({ label: 'On hold', closed: false });
  });
});

describe('applicationProgress', () => {
  it('uses the real stage for Applied, In review, Interview and Hired', () => {
    expect(applicationProgress({ status: 'APPLIED', currentStageType: 'POST_APPLICATION' }))
      .toMatchObject({ current: 0, done: 0, closed: false });
    expect(applicationProgress({ status: 'IN_REVIEW', currentStageType: 'SCREENING' }))
      .toMatchObject({ current: 1, done: 1, closed: false });
    expect(applicationProgress({ status: 'SHORTLISTED', currentStageType: 'INTERVIEW' }))
      .toMatchObject({ current: 2, done: 2, closed: false });
    expect(applicationProgress({ status: 'SHORTLISTED', currentStageType: 'ONBOARD' }))
      .toMatchObject({ current: 3, done: 3, closed: false });
    expect(applicationProgress({ status: 'HIRED', currentStageType: 'ONBOARD' }).steps[3].label).toBe('Hired');
  });

  it('ends a rejected or withdrawn application on Closed, remembering the stage it reached', () => {
    const rejected = applicationProgress({ status: 'REJECTED', currentStageType: 'INTERVIEW' });
    expect(rejected).toMatchObject({ current: 3, done: 2, closed: true });
    expect(rejected.steps.map((step) => step.label)).toEqual(['Applied', 'In review', 'Interview', 'Closed']);
    expect(applicationProgress({ status: 'WITHDRAWN', currentStageType: 'POST_APPLICATION' }))
      .toMatchObject({ current: 3, done: 0, closed: true });
  });

  it('falls back to the old status when the server sends no stage type', () => {
    expect(applicationProgress({ status: 'IN_REVIEW' }).current).toBe(1);
    expect(applicationProgress({ status: 'INTERVIEW' }).current).toBe(2);
  });
});

describe('toAppliedJobs', () => {
  it('takes the company and link from the advert, newest application first', () => {
    const rows = toAppliedJobs(
      [
        application({ id: 'old', createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }),
        application({ id: 'new', createdAt: '2026-10-20T00:00:00Z', updatedAt: '2026-10-22T00:00:00Z' }),
      ],
      new Map([['j-1', advert()]]),
    );
    expect(rows.map((row) => row.id)).toEqual(['new', 'old']);
    expect(rows[0]).toMatchObject({
      companyName: 'Lumora',
      companyLogoUrl: 'https://cdn.test/lumora.png',
      jobPath: '/jobs/data-analyst-lumora',
      updatedAt: '2026-10-22T00:00:00Z',
    });
    // Never updated since it was sent: no "Updated" line.
    expect(rows[1].updatedAt).toBeNull();
  });

  it('borrows the company of a closed advert from the same tenant, and has no link', () => {
    const rows = toAppliedJobs(
      [application({ id: 'open' }), application({ id: 'closed', jobId: 'j-gone' })],
      new Map([
        ['j-1', advert()],
        ['j-gone', null],
      ]),
    );
    expect(rows.find((row) => row.id === 'closed')).toMatchObject({ companyName: 'Lumora', jobPath: null });
  });

  it('leaves the company unknown when nothing names it', () => {
    const [row] = toAppliedJobs([application({ jobId: 'j-gone', tenantId: 't-9' })], new Map([['j-gone', null]]));
    expect(row).toMatchObject({ companyName: null, jobPath: null, jobTitle: 'Data Analyst' });
  });
});

describe('views', () => {
  const rows = [{ status: 'IN_REVIEW' }, { status: 'REJECTED' }, { status: 'WITHDRAWN' }, { status: 'APPLIED' }];

  it('counts how many reached an interview or beyond, and how many were hired', () => {
    const progressed = [
      { status: 'SHORTLISTED' },
      { status: 'INTERVIEW' },
      { status: 'OFFERED' },
      { status: 'HIRED', currentStageType: 'ONBOARD' as const },
      ...rows,
    ];
    expect(progressCounts(progressed)).toEqual({ interviewing: 4, hired: 1 });
  });

  it('splits active from closed', () => {
    expect(viewCounts(rows)).toEqual({ all: 4, active: 2, closed: 2 });
    expect(rows.filter((row) => inView(row, 'active')).map((row) => row.status)).toEqual(['IN_REVIEW', 'APPLIED']);
  });
});
