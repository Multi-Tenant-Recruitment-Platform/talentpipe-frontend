import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CandidateApplicationResponse, JobDetail, MyCandidateProfileResponse } from '../api/types';
import { ApplyError } from '../jobs/applyErrors';
import { authContextMock, LocationProbe, makeUser, setAuth } from '../test/authHarness';
import { axiosError } from '../test/http';
import { formatCalendarDate } from '../utils/format';

const login = vi.fn();
vi.mock('../auth/AuthContext', () => ({ ...authContextMock, useAuth: () => ({ ...authContextMock.useAuth(), login }) }));
vi.mock('../api/publicJobs', () => ({ getPublicJob: vi.fn(), listPublicJobs: vi.fn() }));
vi.mock('../api/applications', () => ({ submitApplication: vi.fn(), MOCK_APPLICATIONS: false }));
vi.mock('../api/candidates', () => ({ candidatesApi: { getMine: vi.fn() } }));

const { getPublicJob } = vi.mocked(await import('../api/publicJobs'));
const { submitApplication } = vi.mocked(await import('../api/applications'));
const { candidatesApi } = vi.mocked(await import('../api/candidates'), { deep: true });
const { ApplyPage } = await import('./ApplyPage');
const { JobDetailPage } = await import('./JobDetailPage');
const { LoginModal } = await import('../components/auth/LoginModal');

const JOB: JobDetail = {
  id: 'job-1',
  title: 'Senior Frontend Engineer',
  companyName: 'Demo Company',
  employmentType: 'FULL_TIME',
  workplaceType: 'HYBRID',
};
const RESPONSE: CandidateApplicationResponse = {
  id: 'app-123',
  jobId: 'job-1',
  candidateId: 'c-1',
  tenantId: 't-1',
  jobTitle: JOB.title,
  status: 'APPLIED',
  createdAt: '2026-09-30T10:00:00Z',
  updatedAt: '2026-09-30T10:00:00Z',
  withdrawnAt: null,
};
const PROFILE: MyCandidateProfileResponse = {
  id: 'c-1',
  fullName: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: null,
  identityCardNumber: '200012345678',
  photoUrl: null,
  inTalentPool: false,
  cv: null,
};
const SAVED_CV = { fileName: 'saved-cv.pdf', sizeBytes: 2048, url: null };
const JOB_PATH = '/jobs/senior-frontend-engineer-demo-company';
const SENT = 'Application submitted successfully!';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationProbe />
      <LoginModal />
      <Routes>
        <Route path="/jobs" element={<p>jobs page</p>} />
        <Route path="/jobs/:jobKey" element={<JobDetailPage />} />
        <Route path="/jobs/:jobKey/apply" element={<ApplyPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const resumeInput = () => screen.getByLabelText(/resume \/ cv/i);
const talentPoolBox = () => screen.getByRole('checkbox', { name: 'Include my CV in the Talent Pool' });
const consentBox = () => screen.getByRole('checkbox', { name: /I agree to Demo Company/ });
const CV = new File(['%PDF-1.7'], 'ada-cv.pdf', { type: 'application/pdf' });
const submitButton = () => screen.getByRole('button', { name: /submit application|submitting/i });

async function openForm(profile: MyCandidateProfileResponse = PROFILE) {
  candidatesApi.getMine.mockResolvedValue(profile);
  renderAt(`${JOB_PATH}/apply`);
  await screen.findByRole('button', { name: 'Submit Application' });
}

/** Ticks the Talent Pool box, adds the CV and agrees. */
async function fillWithCv(user: ReturnType<typeof userEvent.setup>) {
  await user.click(talentPoolBox());
  await user.upload(resumeInput(), CV);
  await user.click(consentBox());
}

beforeEach(() => {
  setAuth({ user: makeUser({ role: 'CANDIDATE' }), initializing: false });
  getPublicJob.mockReset().mockResolvedValue(JOB);
  submitApplication.mockReset().mockResolvedValue(RESPONSE);
  candidatesApi.getMine.mockReset().mockResolvedValue(PROFILE);
});

describe('Apply Now entry point', () => {
  it('opens the application form for the job being viewed, using a readable link', async () => {
    const user = userEvent.setup();
    renderAt(JOB_PATH);
    await user.click(await screen.findByRole('link', { name: 'Apply Now' }));
    expect(getPublicJob).toHaveBeenCalledWith('senior-frontend-engineer-demo-company');
    expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^${JOB_PATH}/apply$`));
    expect(await screen.findByText('Apply for')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: JOB.title })).toBeInTheDocument();
  });

  it('signs a signed-out visitor in over the advert, which is still there if they close the popup', async () => {
    setAuth({ user: null });
    const user = userEvent.setup();
    renderAt(JOB_PATH);
    await user.click(await screen.findByRole('button', { name: 'Apply Now' }));
    const dialog = await screen.findByRole('dialog', { name: 'Welcome back' });
    expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^${JOB_PATH}$`));

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^${JOB_PATH}$`));
    expect(screen.getByRole('button', { name: 'Apply Now' })).toBeInTheDocument();
  });

  it('takes them to the form once they have signed in', async () => {
    setAuth({ user: null });
    const user = userEvent.setup();
    login.mockResolvedValue(makeUser({ role: 'CANDIDATE' }));
    renderAt(JOB_PATH);
    await user.click(await screen.findByRole('button', { name: 'Apply Now' }));
    const dialog = await screen.findByRole('dialog', { name: 'Welcome back' });
    await user.type(within(dialog).getByLabelText(/email/i), 'ada@example.com');
    await user.type(within(dialog).getByLabelText(/password/i), 'secret123');
    await user.click(within(dialog).getByRole('button', { name: /^(log|sign) in$/i }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^${JOB_PATH}/apply$`)));
  });

  it('tells a company user that only candidates can apply', async () => {
    setAuth({ user: makeUser({ role: 'COMPANY_ADMIN' }) });
    renderAt(JOB_PATH);
    expect(await screen.findByText(/Only candidates can apply/)).toBeInTheDocument();
    expect(screen.queryByText('Apply Now')).toBeNull();
  });
});

describe('ApplyPage', () => {
  it('shows the job, the details that will be sent, and only the fields that are saved', async () => {
    await openForm({ ...PROFILE, phone: '+94 77 123 4567' });
    expect(screen.getByRole('heading', { level: 1, name: JOB.title })).toBeInTheDocument();
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(screen.getByText('+94 77 123 4567')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'edit your profile' })).toHaveAttribute('href', '/profile');
    expect(screen.queryAllByRole('textbox')).toEqual([]);
    expect(consentBox()).toHaveAttribute('aria-required', 'true');
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', JOB_PATH);
  });

  it('says when the profile has no phone number', async () => {
    await openForm();
    expect(screen.getByText('Not added')).toBeInTheDocument();
  });

  it('offers a retry when the profile cannot be loaded', async () => {
    const user = userEvent.setup();
    candidatesApi.getMine.mockRejectedValueOnce(axiosError(500));
    renderAt(`${JOB_PATH}/apply`);
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load your profile/);
    expect(screen.queryByRole('button', { name: 'Submit Application' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Submit Application' })).toBeInTheDocument();
  });

  it('shows what is missing and focuses the first problem instead of submitting', async () => {
    const user = userEvent.setup();
    await openForm();
    await user.click(talentPoolBox());
    await user.click(submitButton());
    expect(submitApplication).not.toHaveBeenCalled();
    expect(resumeInput()).toHaveFocus();
    expect(resumeInput()).toHaveAccessibleDescription('Upload your resume or CV.');
    expect(consentBox()).toHaveAttribute('aria-invalid', 'true');

    await user.upload(resumeInput(), CV);
    expect(resumeInput()).not.toHaveAttribute('aria-invalid');
    await user.click(submitButton());
    expect(consentBox()).toHaveFocus();
  });

  it('shows the chosen resume and lets the candidate remove it', async () => {
    const user = userEvent.setup();
    await openForm();
    await user.click(talentPoolBox());
    expect(resumeInput()).toHaveAccessibleDescription('PDF or DOCX, up to 5.0 MB. It will also be saved to your profile.');
    await user.upload(resumeInput(), CV);
    expect(screen.getByText('ada-cv.pdf')).toBeInTheDocument();
    expect(screen.getByText('1 KB')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove ada-cv.pdf' }));
    expect(screen.queryByText('ada-cv.pdf')).toBeNull();
  });

  it('rejects a resume of the wrong type as soon as it is picked', async () => {
    const user = userEvent.setup({ applyAccept: false });
    await openForm();
    await user.click(talentPoolBox());
    await user.upload(resumeInput(), new File(['png'], 'photo.png', { type: 'image/png' }));
    expect(resumeInput()).toHaveAccessibleDescription('Upload a PDF or DOCX file.');
    await user.upload(resumeInput(), CV);
    expect(resumeInput()).not.toHaveAttribute('aria-invalid');
  });

  it('accepts a resume dropped onto the upload area', async () => {
    const user = userEvent.setup();
    await openForm();
    await user.click(talentPoolBox());
    fireEvent.drop(screen.getByText('Choose a file'), { dataTransfer: { files: [CV] } });
    expect(await screen.findByText('ada-cv.pdf')).toBeInTheDocument();
  });

  it('ignores repeat submits while one is in flight and locks the form', async () => {
    const user = userEvent.setup();
    let resolve!: (value: CandidateApplicationResponse) => void;
    submitApplication.mockReturnValue(new Promise((r) => (resolve = r)));
    await openForm();
    await fillWithCv(user);
    await user.click(submitButton());
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveTextContent('Submitting…');
    expect(resumeInput()).toBeDisabled();
    expect(consentBox()).toBeDisabled();
    await user.dblClick(submitButton());
    await user.keyboard('{Enter}');
    resolve(RESPONSE);
    expect(await screen.findByRole('heading', { name: SENT })).toHaveFocus();
    expect(submitApplication).toHaveBeenCalledTimes(1);
    expect(screen.getByText('app-123')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit application/i })).toBeNull();
  });

  it('keeps the answers, reads the profile again and allows a retry when submission fails', async () => {
    const user = userEvent.setup();
    submitApplication.mockRejectedValueOnce(new Error('offline'));
    await openForm();
    await fillWithCv(user);
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not submit your application/i);
    expect(screen.getByText('ada-cv.pdf')).toBeInTheDocument();
    expect(candidatesApi.getMine).toHaveBeenCalledTimes(2);
    await user.click(submitButton());
    expect(await screen.findByRole('heading', { name: SENT })).toBeInTheDocument();
  });

  describe('the Talent Pool choice', () => {
    it('starts unticked; left alone, says that no CV goes with the application and sends none', async () => {
      const user = userEvent.setup();
      await openForm();
      expect(talentPoolBox()).not.toBeChecked();
      expect(screen.getByText(/will be sent without a CV/)).toBeInTheDocument();
      expect(screen.queryByLabelText(/resume \/ cv/i)).toBeNull();
      await user.click(consentBox());
      await user.click(submitButton());
      await screen.findByRole('heading', { name: SENT });
      expect(submitApplication).toHaveBeenCalledWith('job-1', { consentGiven: true, includeInTalentPool: false }, null);
    });

    it('ticked, sends the CV and the choice', async () => {
      const user = userEvent.setup();
      await openForm();
      await fillWithCv(user);
      await user.click(submitButton());
      await screen.findByRole('heading', { name: SENT });
      expect(submitApplication).toHaveBeenCalledWith('job-1', { consentGiven: true, includeInTalentPool: true }, CV);
    });

    it('unticked again, does not send the CV that was picked meanwhile', async () => {
      const user = userEvent.setup();
      await openForm();
      await fillWithCv(user);
      await user.click(talentPoolBox());
      await user.click(submitButton());
      await screen.findByRole('heading', { name: SENT });
      expect(submitApplication).toHaveBeenCalledWith('job-1', { consentGiven: true, includeInTalentPool: false }, null);
    });

    it('tells a member that leaving it unticked does not remove them, and still takes a CV', async () => {
      await openForm({ ...PROFILE, inTalentPool: true });
      expect(talentPoolBox()).not.toBeChecked();
      expect(talentPoolBox()).toHaveAccessibleDescription(/already in the Talent Pool/);
      expect(resumeInput()).toHaveAttribute('aria-required', 'true');
    });
  });

  it('offers the CV on the profile, so a new one is optional', async () => {
    const user = userEvent.setup();
    await openForm({ ...PROFILE, inTalentPool: true, cv: SAVED_CV });
    expect(resumeInput()).toHaveAccessibleDescription(/We’ll send saved-cv\.pdf.*replace the one on your profile/);
    expect(resumeInput()).toHaveAttribute('aria-required', 'false');
    await user.click(consentBox());
    await user.click(submitButton());
    await screen.findByRole('heading', { name: SENT });
    expect(submitApplication).toHaveBeenCalledWith('job-1', expect.anything(), null);
  });

  it('shows why an application was refused, with the way forward', async () => {
    const user = userEvent.setup();
    submitApplication.mockRejectedValue(new ApplyError('already-applied'));
    await openForm();
    await user.click(consentBox());
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/already applied for this job/i);
    expect(screen.getByRole('link', { name: 'See your applied jobs' })).toHaveAttribute('href', '/applications');
  });

  it('shows the deadline as a readable date', async () => {
    const user = userEvent.setup();
    submitApplication.mockRejectedValue(axiosError(422, 'Applications for this vacancy closed on 2026-12-01.'));
    await openForm();
    await user.click(consentBox());
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      `Applications for this vacancy closed on ${formatCalendarDate('2026-12-01')}.`,
    );
  });

  it('goes back to the job without submitting on Cancel', async () => {
    const user = userEvent.setup();
    await openForm();
    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^${JOB_PATH}$`));
    expect(submitApplication).not.toHaveBeenCalled();
  });

  it('explains when the job cannot be applied to', async () => {
    getPublicJob.mockResolvedValue(null);
    renderAt('/jobs/gone/apply');
    expect(await screen.findByText('This job is not available.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit application/i })).toBeNull();
  });
});
