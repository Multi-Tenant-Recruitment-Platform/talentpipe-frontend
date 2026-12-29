import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApplicantPage, ApplicantReview, ApplicantRow } from '../../api/types';
import { EMPTY_COUNTS } from '../../dashboard/applicants';
import { authContextMock, makeUser, setAuth } from '../../test/authHarness';
import { makeVacancy } from '../../test/vacancyFixtures';
import { ApplicantPanelRoute, VacancyApplicantsPage } from './VacancyApplicantsPage';

/**
 * One vacancy's applicants and the applicant panel over them, against mocked
 * APIs: what opens, what it shows, and how it moves between applicants.
 */

vi.setConfig({ testTimeout: 20_000 });
vi.mock('../../auth/AuthContext', () => authContextMock);

const applicants = vi.hoisted(() => ({
  list: vi.fn(),
  summary: vi.fn(),
  review: vi.fn(),
  cv: vi.fn(),
  advanceToInterview: vi.fn(),
  reject: vi.fn(),
}));
vi.mock('../../api/applicants', () => ({ applicantsApi: applicants }));

const jobs = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../api/jobs', () => ({ jobsApi: jobs }));

function row(id: string, name: string, score: number, reviewStatus: ApplicantRow['reviewStatus']): ApplicantRow {
  return {
    applicationId: id,
    candidateName: name,
    email: `${id}@mail.test`,
    appliedAt: '2026-11-20T09:00:00Z',
    score,
    scoreStatus: 'SCORED',
    reviewStatus,
    currentStage: null,
  };
}

const rows = [
  row('a-1', 'Ashan Gunasekara', 54, 'ADVANCED_BY_RECRUITER'),
  row('a-2', 'Mohamed Aadhil', 69, 'REJECTED'),
];

const page: ApplicantPage = {
  content: rows,
  page: 0,
  size: 20,
  totalElements: 2,
  totalPages: 1,
  counts: { ...EMPTY_COUNTS, all: 2, autoAdvanced: 1, advancedByRecruiter: 1, rejected: 1 },
  thresholds: { auto: 80, manual: 70, fromPipeline: true },
  blindMode: false,
  lastChangedAt: '2026-11-27T10:00:00Z',
};

function review(id: string, name: string, over: Partial<ApplicantReview> = {}): ApplicantReview {
  return {
    candidate: { name, email: `${id}@mail.test`, phone: '+94 77 312 4587', location: 'Colombo 07' },
    application: {
      id,
      appliedAt: '2026-11-20T09:00:00Z',
      status: 'SHORTLISTED',
      reviewStatus: 'ADVANCED_BY_RECRUITER',
      decidedAt: '2026-11-22T09:00:00Z',
      version: 3,
      vacancy: { id: 'v-1', title: 'Senior Backend Engineer', status: 'PUBLISHED', blindMode: false },
    },
    score: {
      status: 'SCORED',
      overallScore: 54,
      outcome: 'AUTO_REJECTED',
      autoThresholdUsed: 80,
      manualThresholdUsed: 70,
      modelVersion: 'gemini-embedding-001',
      scoredAt: '2026-11-20T09:05:00Z',
    },
    thresholds: { auto: 80, manual: 70, fromPipeline: true },
    stages: [
      { id: 's-0', name: 'Applied', type: 'POST_APPLICATION', position: 0, benchmark: null },
      { id: 's-1', name: 'Screening', type: 'SCREENING', position: 1, benchmark: null },
      { id: 's-2', name: 'Technical interview', type: 'INTERVIEW', position: 2, benchmark: 75 },
    ],
    currentStageId: 's-1',
    history: [
      { type: 'SUBMITTED', at: '2026-11-20T09:00:00Z', fromStage: null, toStage: 'Applied', fromReviewStatus: null, toReviewStatus: 'PENDING_SCREENING', actorName: null, reason: null, score: null },
      { type: 'AI_SCREENED', at: '2026-11-20T09:05:00Z', fromStage: 'Applied', toStage: 'Screening', fromReviewStatus: 'PENDING_SCREENING', toReviewStatus: 'REJECTED', actorName: null, reason: null, score: 54 },
      { type: 'SHORTLISTED', at: '2026-11-22T09:00:00Z', fromStage: 'Screening', toStage: 'Screening', fromReviewStatus: 'REJECTED', toReviewStatus: 'ADVANCED_BY_RECRUITER', actorName: 'Kasun Perera', reason: null, score: null },
    ],
    cv: null,
    ...over,
  };
}

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/dashboard/applicants/:jobId" element={<VacancyApplicantsPage />}>
          <Route path=":applicationId" element={<ApplicantPanelRoute />} />
        </Route>
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  setAuth({ user: makeUser({ role: 'HR_MANAGER' }) });
  Object.values(applicants).forEach((fn) => fn.mockReset());
  jobs.get.mockReset();
  jobs.get.mockResolvedValue(makeVacancy({ id: 'v-1', title: 'Senior Backend Engineer', status: 'PUBLISHED' }));
  applicants.list.mockResolvedValue(page);
  applicants.review.mockImplementation((id: string) =>
    Promise.resolve(review(id, id === 'a-1' ? 'Ashan Gunasekara' : 'Mohamed Aadhil')),
  );
});

describe('VacancyApplicantsPage', () => {
  it('names the vacancy in a slim header, without the advert', async () => {
    renderAt('/dashboard/applicants/v-1');

    expect(await screen.findByRole('heading', { level: 1, name: 'Senior Backend Engineer' })).toBeInTheDocument();
    expect(await screen.findAllByTestId('applicant-row')).toHaveLength(2);
    expect(screen.queryByText(/Key responsibilities/i)).not.toBeInTheDocument();
  });

  it('opens an applicant from the list, keeping the filters in the address', async () => {
    renderAt('/dashboard/applicants/v-1?band=all&sort=score');

    fireEvent.click(await screen.findByRole('link', { name: 'Ashan Gunasekara' }));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/dashboard/applicants/v-1/a-1?band=all&sort=score'),
    );
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    expect(await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' })).toBeInTheDocument();
  });
});

describe('the applicant panel', () => {
  it('shows who applied, the score ring, where they are, and why', async () => {
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });

    expect(await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' })).toBeInTheDocument();
    expect(within(panel).getByText('a-1@mail.test')).toBeInTheDocument();
    expect(within(panel).getByLabelText('Semantic Match 54 out of 100')).toBeInTheDocument();
    expect(within(panel).getByText('Advanced by recruiter')).toBeInTheDocument();
    // The steps, with Screening as the current one.
    expect(within(panel).getByText('Technical interview')).toBeInTheDocument();
    expect(within(panel).getByRole('heading', { name: 'CV match' })).toBeInTheDocument();
    expect(within(panel).getByText('Low match')).toBeInTheDocument();
    expect(within(panel).getByText('Scored 54, a low match: below 70. A recruiter has advanced them.')).toBeInTheDocument();
    expect(within(panel).getByText(/Model gemini-embedding-001/)).toBeInTheDocument();
    expect(within(panel).queryByText('Demo score — not an AI assessment')).not.toBeInTheDocument();
  });

  it('shows a single Semantic Match score and never claims rubric-only scoring', async () => {
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    expect(await within(panel).findByLabelText('Semantic Match 54 out of 100')).toBeInTheDocument();
    expect(within(panel).getByText('Semantic Match')).toBeInTheDocument();
    expect(within(panel).queryByText(/Rubric only/)).not.toBeInTheDocument();
  });

  it('shows pending copy instead of rubric-only when the application has not been scored', async () => {
    applicants.review.mockResolvedValue(review('a-1', 'Ashan Gunasekara', { score: null }));
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    expect(await within(panel).findByText('No score')).toBeInTheDocument();
    expect(within(panel).queryByText(/Rubric only/)).not.toBeInTheDocument();
  });

  it('lists the history, newest first, with who did what', async () => {
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });

    fireEvent.click(within(panel).getByRole('tab', { name: 'History (3)' }));

    // Only the history tab: "Applied" is also a pipeline step and a field label.
    const history = await within(panel).findByRole('tabpanel', { name: 'History (3)' });
    const lines = within(history).getAllByText(/^(Applied|Screened by AI|Shortlisted)$/);
    expect(lines.map((line) => line.firstChild?.textContent)).toEqual(['Shortlisted', 'Screened by AI', 'Applied']);
    expect(within(history).getByText(/Kasun Perera/)).toBeInTheDocument();
    expect(within(history).getByText('Scored 54 / 100')).toBeInTheDocument();
  });

  it('says plainly when there is no CV', async () => {
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });

    fireEvent.click(within(panel).getByRole('tab', { name: 'CV' }));

    expect(await within(panel).findByText('No CV with this application')).toBeInTheDocument();
    expect(applicants.cv).not.toHaveBeenCalled();
  });

  it('moves to the next applicant in the list without closing', async () => {
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });

    fireEvent.click(within(panel).getByRole('button', { name: 'Next applicant' }));

    expect(await within(panel).findByRole('heading', { name: 'Mohamed Aadhil' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/dashboard/applicants/v-1/a-2');
    expect(within(panel).getByRole('button', { name: 'Next applicant' })).toBeDisabled();
  });

  it('hides who the candidate is in blind mode', async () => {
    applicants.review.mockResolvedValue(
      review('a-1', 'Applicant #1', {
        candidate: { name: 'Applicant #1', email: null, phone: null, location: null },
        application: { ...review('a-1', 'x').application, vacancy: { id: 'v-1', title: 'Senior Backend Engineer', status: 'PUBLISHED', blindMode: true } },
      }),
    );
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });

    expect(await within(panel).findByRole('heading', { name: 'Applicant #1' })).toBeInTheDocument();
    expect(within(panel).getByText(/Blind mode is on/)).toBeInTheDocument();
    expect(within(panel).queryByText(/@mail\.test/)).not.toBeInTheDocument();
  });

  it('shows only the masked text of the CV in blind mode, never the file', async () => {
    applicants.review.mockResolvedValue(
      review('a-1', 'Applicant #1', {
        application: { ...review('a-1', 'x').application, vacancy: { id: 'v-1', title: 'Senior Backend Engineer', status: 'PUBLISHED', blindMode: true } },
        cv: { fileName: 'CV', mimeType: 'application/pdf', sizeBytes: 1024, maskedText: '[REDACTED_NAME] builds Java services' },
      }),
    );
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Applicant #1' });

    fireEvent.click(within(panel).getByRole('tab', { name: 'CV' }));

    expect(await within(panel).findByText('[REDACTED_NAME] builds Java services')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: /Download/ })).not.toBeInTheDocument();
    expect(applicants.cv).not.toHaveBeenCalled();
  });

  it('explains an application that is not the viewer’s to see', async () => {
    applicants.review.mockRejectedValue(
      new AxiosError('nope', '404', undefined, undefined, { status: 404, data: {} } as AxiosResponse),
    );
    renderAt('/dashboard/applicants/v-1/a-1');

    expect(await screen.findByText("This application isn't available")).toBeInTheDocument();
  });

  it('closes back to the same filtered list', async () => {
    renderAt('/dashboard/applicants/v-1/a-1?band=rejected');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });

    fireEvent.click(within(panel).getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/dashboard/applicants/v-1?band=rejected'));
  });
});

describe('someone hired', () => {
  function hiredReview(blindMode: boolean): ApplicantReview {
    const base = review('a-1', 'Ashan Gunasekara');
    return {
      ...base,
      application: {
        ...base.application,
        status: 'HIRED',
        reviewStatus: 'HIRED',
        hiredAt: '2026-12-20T09:00:00Z',
        vacancy: { ...base.application.vacancy, blindMode },
      },
      stages: [...base.stages, { id: 's-3', name: 'Onboard', type: 'ONBOARD', position: 3, benchmark: null }],
      currentStageId: 's-3',
      history: [
        ...base.history,
        { type: 'HIRED', at: '2026-12-10T09:00:00Z', fromStage: 'Technical interview', toStage: 'Onboard', fromReviewStatus: 'ADVANCED_BY_RECRUITER', toReviewStatus: 'HIRED', actorName: 'Kasun Perera', reason: null, score: null },
        { type: 'STAGE_CHANGED', at: '2026-12-11T09:00:00Z', fromStage: 'Onboard', toStage: 'Technical interview', fromReviewStatus: 'HIRED', toReviewStatus: 'ADVANCED_BY_RECRUITER', actorName: 'Kasun Perera', reason: null, score: null },
        { type: 'HIRED', at: '2026-12-20T09:00:00Z', fromStage: 'Technical interview', toStage: 'Onboard', fromReviewStatus: 'ADVANCED_BY_RECRUITER', toReviewStatus: 'HIRED', actorName: 'Nadia Fernando', reason: null, score: null },
      ],
    };
  }

  it('shows the hire date, who hired them, and no way to reject them', async () => {
    applicants.review.mockResolvedValue(hiredReview(false));
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });

    expect(within(panel).getByText('Hired on')).toBeInTheDocument();
    expect(within(panel).getByText('Dec 20, 2026')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: /Send to interview/ })).not.toBeInTheDocument();

    fireEvent.click(within(panel).getByRole('tab', { name: 'History (6)' }));
    const history = await within(panel).findByRole('tabpanel', { name: 'History (6)' });
    const lines = Array.from(history.querySelectorAll('[data-origin]')).map((line) => line.textContent);
    expect(lines[0]).toMatch(/^Hired · Manual · Nadia FernandoOn Dec 20, 2026/);
    expect(lines[1]).toMatch(/^Hire undone · Manual · Kasun PereraNow in Technical interview/);
  });

  it('shows who they are and how to reach them, even on a blind-mode job', async () => {
    applicants.review.mockResolvedValue(hiredReview(true));
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });

    expect(await within(panel).findByRole('link', { name: 'a-1@mail.test' })).toBeInTheDocument();
    expect(within(panel).queryByText(/Blind mode is on/)).not.toBeInTheDocument();
  });
});

describe('sending to interview', () => {
  function manualReview(over: Partial<ApplicantReview['application']> = {}) {
    const base = review('a-1', 'Ashan Gunasekara');
    return { ...base, application: { ...base.application, status: 'APPLIED', reviewStatus: 'MANUAL_REVIEW' as const, decidedAt: null, ...over } };
  }

  it('offers it for a manual-review applicant, and records it after confirming', async () => {
    applicants.review.mockResolvedValue(manualReview());
    const advanced = review('a-1', 'Ashan Gunasekara', {
      currentStageId: 's-2',
    });
    applicants.advanceToInterview = vi.fn().mockResolvedValue(advanced);
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });
    applicants.list.mockClear();

    fireEvent.click(within(panel).getByRole('button', { name: /Send to interview/ }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Send to the interview stage?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Send to interview' }));

    await waitFor(() => expect(applicants.advanceToInterview).toHaveBeenCalledWith('a-1', 3));
    expect(await screen.findByText('Ashan Gunasekara was sent to the interview stage.')).toBeInTheDocument();
    // The list behind the panel reloads to match.
    await waitFor(() => expect(applicants.list).toHaveBeenCalled());
    expect(within(panel).queryByRole('button', { name: /Send to interview/ })).not.toBeInTheDocument();
  });

  it('offers it for a new applicant, whatever their score', async () => {
    applicants.review.mockResolvedValue(manualReview({ reviewStatus: 'PENDING_SCREENING' }));
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });

    expect(within(panel).getByText('Awaiting review')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /Send to interview/ })).toBeEnabled();
  });

  it('is not offered once an applicant is advanced or rejected', async () => {
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });

    expect(within(panel).queryByRole('button', { name: /Send to interview/ })).not.toBeInTheDocument();
  });

  it('is not offered to someone who may not move applicants', async () => {
    setAuth({ user: makeUser({ role: 'INTERVIEWER' }) });
    applicants.review.mockResolvedValue(manualReview());
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });

    expect(within(panel).queryByRole('button', { name: /Send to interview/ })).not.toBeInTheDocument();
  });

  it('shows the latest version when someone else decided first', async () => {
    applicants.review.mockResolvedValue(manualReview());
    applicants.advanceToInterview = vi
      .fn()
      .mockRejectedValue(new AxiosError('stale', '409', undefined, undefined, { status: 409, data: {} } as AxiosResponse));
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });

    fireEvent.click(within(panel).getByRole('button', { name: /Send to interview/ }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Send to the interview stage?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Send to interview' }));

    expect(await screen.findByText(/Someone else updated this applicant/)).toBeInTheDocument();
    await waitFor(() => expect(applicants.review).toHaveBeenCalledTimes(2));
  });
});

describe('rejecting', () => {
  it('asks first, then rejects the version on screen and reloads', async () => {
    applicants.reject.mockResolvedValue(undefined);
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });
    applicants.list.mockClear();

    fireEvent.click(within(panel).getByRole('button', { name: 'Reject' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Reject this applicant?' });
    expect(applicants.reject).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Reject applicant' }));

    await waitFor(() => expect(applicants.reject).toHaveBeenCalledWith('a-1', 3));
    expect(await screen.findByText(/Ashan Gunasekara was rejected/)).toBeInTheDocument();
    expect(applicants.review).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(applicants.list).toHaveBeenCalled());
  });

  it('shows the latest version instead when someone else has just updated the applicant', async () => {
    applicants.reject.mockRejectedValueOnce(
      new AxiosError('stale', '409', undefined, undefined, { status: 409, data: {} } as AxiosResponse),
    );
    // Opened while waiting for review; a colleague then sent them on.
    const latest = review('a-1', 'Ashan Gunasekara');
    latest.application.version = 4;
    const opened = review('a-1', 'Ashan Gunasekara');
    opened.application.reviewStatus = 'MANUAL_REVIEW';
    applicants.review.mockResolvedValueOnce(opened).mockResolvedValue(latest);
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });
    await within(panel).findByRole('heading', { name: 'Ashan Gunasekara' });
    expect(within(panel).queryByText('Advanced by recruiter')).not.toBeInTheDocument();
    applicants.list.mockClear();

    fireEvent.click(within(panel).getByRole('button', { name: 'Reject' }));
    let confirm = await screen.findByRole('alertdialog', { name: 'Reject this applicant?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Reject applicant' }));

    expect(await screen.findByText(/Someone else updated this applicant/)).toBeInTheDocument();
    expect(await within(panel).findByText('Advanced by recruiter')).toBeInTheDocument();
    expect(screen.queryByText(/was rejected/)).not.toBeInTheDocument();
    // Never retried by itself: the recruiter decides again, on what is true now.
    expect(applicants.reject.mock.calls).toEqual([['a-1', 3]]);
    await waitFor(() => expect(applicants.list).toHaveBeenCalled());

    applicants.reject.mockResolvedValue(undefined);
    fireEvent.click(within(panel).getByRole('button', { name: 'Reject' }));
    confirm = await screen.findByRole('alertdialog', { name: 'Reject this applicant?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Reject applicant' }));
    await waitFor(() => expect(applicants.reject).toHaveBeenLastCalledWith('a-1', 4));
  });

  it('is not offered for a rejected applicant, nor to someone who may not move applicants', async () => {
    const rejected = review('a-1', 'Ashan Gunasekara');
    applicants.review.mockResolvedValue({
      ...rejected,
      application: { ...rejected.application, status: 'REJECTED', reviewStatus: 'REJECTED' },
    });
    const { unmount } = renderAt('/dashboard/applicants/v-1/a-1');
    await screen.findByRole('heading', { name: 'Ashan Gunasekara' });
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
    unmount();

    setAuth({ user: makeUser({ role: 'INTERVIEWER' }) });
    applicants.review.mockResolvedValue(rejected);
    renderAt('/dashboard/applicants/v-1/a-1');
    await screen.findByRole('heading', { name: 'Ashan Gunasekara' });
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
  });
});

describe('the overview', () => {
  it('labels a score from the local stand-in as a demo', async () => {
    const base = review('a-1', 'Ashan Gunasekara');
    applicants.review.mockResolvedValue({ ...base, score: { ...base.score!, modelVersion: 'stub-v1' } });
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });

    expect(await within(panel).findByText('Demo score — not an AI assessment')).toBeInTheDocument();
  });

  it('says so when there is no match score yet', async () => {
    const base = review('a-1', 'Ashan Gunasekara', { score: null });
    applicants.review.mockResolvedValue({
      ...base,
      application: { ...base.application, reviewStatus: 'PENDING_SCREENING', decidedAt: null },
    });
    renderAt('/dashboard/applicants/v-1/a-1');
    const panel = await screen.findByRole('dialog', {}, { timeout: 5000 });

    expect(await within(panel).findByText(/There is no match score yet/)).toBeInTheDocument();
    expect(within(panel).getByText('Match pending')).toBeInTheDocument();
  });

  it('lists applicants without an email column', async () => {
    renderAt('/dashboard/applicants/v-1');
    await screen.findAllByTestId('applicant-row');

    expect(screen.queryByRole('columnheader', { name: 'Email' })).not.toBeInTheDocument();
    expect(screen.queryByText('a-1@mail.test')).not.toBeInTheDocument();
  });
});
