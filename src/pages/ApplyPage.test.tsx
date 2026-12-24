import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubmittedApplication } from '../api/applications';
import type { JobDetail, MyCandidateProfileResponse } from '../api/types';
import { ApplyError } from '../jobs/applyErrors';
import { authContextMock, LocationProbe, makeUser, setAuth } from '../test/authHarness';
import { axiosError } from '../test/http';

vi.mock('../auth/AuthContext', () => authContextMock);
vi.mock('../api/publicJobs', () => ({ getPublicJob: vi.fn(), listPublicJobs: vi.fn() }));
vi.mock('../api/applications', () => ({ submitApplication: vi.fn(), MOCK_APPLICATIONS: false }));
vi.mock('../api/candidates', () => ({ candidatesApi: { getMine: vi.fn() } }));

const { getPublicJob } = vi.mocked(await import('../api/publicJobs'));
const { submitApplication } = vi.mocked(await import('../api/applications'));
const { candidatesApi } = vi.mocked(await import('../api/candidates'), { deep: true });
const { ApplyPage } = await import('./ApplyPage');
const { JobDetailPage } = await import('./JobDetailPage');

const JOB: JobDetail = {
  id: 'job-1',
  title: 'Senior Frontend Engineer',
  companyName: 'Demo Company',
  employmentType: 'FULL_TIME',
  workplaceType: 'HYBRID',
};
const RESPONSE: SubmittedApplication = {
  application: {
    id: 'app-123',
    jobId: 'job-1',
    candidateId: 'c-1',
    tenantId: 't-1',
    jobTitle: JOB.title,
    status: 'APPLIED',
    createdAt: '2026-09-30T10:00:00Z',
    updatedAt: '2026-09-30T10:00:00Z',
    withdrawnAt: null,
  },
  leftInTalentPool: false,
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
const JOB_PATH = '/jobs/senior-frontend-engineer-demo-company';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationProbe />
      <Routes>
        <Route path="/jobs" element={<p>jobs page</p>} />
        <Route path="/jobs/:jobKey" element={<JobDetailPage />} />
        <Route path="/jobs/:jobKey/apply" element={<ApplyPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const nameInput = () => screen.getByLabelText(/full name/i);
const emailInput = () => screen.getByLabelText(/^email/i);
const phoneInput = () => screen.getByLabelText(/phone number/i);
const resumeInput = () => screen.getByLabelText(/resume \/ cv/i);
const talentPoolBox = () => screen.getByRole('checkbox', { name: 'Include my CV in the Talent Pool' });
const consentBox = () => screen.getByRole('checkbox', { name: /I agree to Demo Company/ });
const CV = new File(['%PDF-1.7'], 'ada-cv.pdf', { type: 'application/pdf' });
const submitButton = () => screen.getByRole('button', { name: /submit application|submitting/i });

function signInWith(profile: MyCandidateProfileResponse) {
  setAuth({ user: makeUser({ role: 'CANDIDATE', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }) });
  candidatesApi.getMine.mockResolvedValue(profile);
}

async function openForm() {
  renderAt(`${JOB_PATH}/apply`);
  await screen.findByRole('heading', { level: 1, name: JOB.title });
}

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.type(nameInput(), '  Ada Lovelace ');
  await user.type(emailInput(), 'ada@example.com');
  await user.type(phoneInput(), '+94 77 123 4567');
  await user.upload(resumeInput(), CV);
  await user.click(consentBox());
}

beforeEach(() => {
  setAuth({ user: null });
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
});

describe('ApplyPage', () => {
  it('shows the selected job clearly with the form and its actions', async () => {
    await openForm();
    expect(screen.getByText('Demo Company')).toBeInTheDocument();
    expect(nameInput()).toBeRequired();
    expect(emailInput()).toBeRequired();
    expect(phoneInput()).toBeRequired();
    expect(resumeInput()).toHaveAttribute('aria-required', 'true');
    expect(consentBox()).toHaveAttribute('aria-required', 'true');
    expect(screen.getByLabelText(/current location/i)).not.toBeRequired();
    expect(screen.getByLabelText(/current job title/i)).not.toBeRequired();
    expect(screen.getByLabelText(/years of experience/i)).not.toBeRequired();
    expect(screen.getByLabelText(/cover letter/i)).not.toBeRequired();
    expect(submitButton()).toHaveTextContent('Submit Application');
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', JOB_PATH);
  });

  it('prefills name and email for a signed-in candidate', async () => {
    setAuth({ user: makeUser({ role: 'CANDIDATE', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }) });
    await openForm();
    expect(nameInput()).toHaveValue('Ada Lovelace');
    expect(emailInput()).toHaveValue('ada@example.com');
  });

  it('shows what is missing and focuses the first problem instead of submitting', async () => {
    const user = userEvent.setup();
    await openForm();
    await user.click(submitButton());
    expect(submitApplication).not.toHaveBeenCalled();
    expect(nameInput()).toHaveFocus();
    expect(nameInput()).toHaveAccessibleDescription('Enter your full name.');
    expect(emailInput()).toHaveAttribute('aria-invalid', 'true');
    expect(phoneInput()).toHaveAttribute('aria-invalid', 'true');
    expect(resumeInput()).toHaveAccessibleDescription('Upload your resume or CV.');
    expect(consentBox()).toHaveAttribute('aria-invalid', 'true');
  });

  it('focuses the resume when it is the only thing missing', async () => {
    const user = userEvent.setup();
    await openForm();
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Remove ada-cv.pdf' }));
    await user.click(submitButton());
    expect(submitApplication).not.toHaveBeenCalled();
    expect(resumeInput()).toHaveFocus();
  });

  it('shows the chosen resume and lets the candidate remove it', async () => {
    const user = userEvent.setup();
    await openForm();
    expect(resumeInput()).toHaveAccessibleDescription('PDF or DOCX, up to 5.0 MB.');
    await user.upload(resumeInput(), CV);
    expect(screen.getByText('ada-cv.pdf')).toBeInTheDocument();
    expect(screen.getByText('1 KB')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove ada-cv.pdf' }));
    expect(screen.queryByText('ada-cv.pdf')).toBeNull();
    expect(screen.getByText('Choose a file')).toBeInTheDocument();
  });

  it('rejects a resume of the wrong type as soon as it is picked', async () => {
    const user = userEvent.setup({ applyAccept: false });
    await openForm();
    await user.upload(resumeInput(), new File(['png'], 'photo.png', { type: 'image/png' }));
    expect(resumeInput()).toHaveAttribute('aria-invalid', 'true');
    expect(resumeInput()).toHaveAccessibleDescription('Upload a PDF or DOCX file.');

    await user.upload(resumeInput(), CV);
    expect(resumeInput()).not.toHaveAttribute('aria-invalid');
  });

  it('accepts a resume dropped onto the upload area', async () => {
    await openForm();
    fireEvent.drop(screen.getByText('Choose a file'), { dataTransfer: { files: [CV] } });
    expect(await screen.findByText('ada-cv.pdf')).toBeInTheDocument();
  });

  it('re-checks a field as it is corrected after a failed attempt', async () => {
    const user = userEvent.setup();
    await openForm();
    await user.type(emailInput(), 'ada');
    await user.click(submitButton());
    expect(emailInput()).toHaveAccessibleDescription(/valid email/i);
    await user.type(emailInput(), '@example.com');
    expect(emailInput()).not.toHaveAttribute('aria-invalid');
  });

  it('submits once and replaces the form with the confirmation', async () => {
    const user = userEvent.setup();
    await openForm();
    await fillRequired(user);
    await user.type(screen.getByLabelText(/current location/i), 'Colombo, Sri Lanka');
    await user.type(screen.getByLabelText(/current job title/i), 'Frontend Engineer');
    await user.type(screen.getByLabelText(/years of experience/i), '6');
    await user.type(screen.getByLabelText(/cover letter/i), 'I love accessible UI.');
    await user.click(submitButton());

    const heading = await screen.findByRole('heading', { name: 'Application submitted successfully!' });
    expect(heading).toHaveFocus();
    expect(submitApplication).toHaveBeenCalledTimes(1);
    expect(submitApplication).toHaveBeenCalledWith(
      'job-1',
      {
        fullName: 'Ada Lovelace',
        email: 'ada@example.com',
        phone: '+94 77 123 4567',
        location: 'Colombo, Sri Lanka',
        currentTitle: 'Frontend Engineer',
        yearsOfExperience: 6,
        portfolioUrl: null,
        coverLetter: 'I love accessible UI.',
        consentGiven: true,
        includeInTalentPool: false,
      },
      CV,
    );
    expect(screen.getByText('app-123')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit application/i })).toBeNull();
    expect(screen.getByRole('link', { name: 'Browse more jobs' })).toHaveAttribute('href', '/');
  });

  it('ignores repeat submits while one is in flight and locks the form', async () => {
    const user = userEvent.setup();
    let resolve!: (value: SubmittedApplication) => void;
    submitApplication.mockReturnValue(new Promise((r) => (resolve = r)));
    await openForm();
    await fillRequired(user);

    await user.click(submitButton());
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveTextContent('Submitting…');
    expect(nameInput()).toBeDisabled();
    expect(resumeInput()).toBeDisabled();
    expect(consentBox()).toBeDisabled();
    await user.dblClick(submitButton());
    await user.keyboard('{Enter}');
    expect(submitApplication).toHaveBeenCalledTimes(1);

    resolve(RESPONSE);
    expect(await screen.findByRole('heading', { name: 'Application submitted successfully!' })).toBeInTheDocument();
    expect(submitApplication).toHaveBeenCalledTimes(1);
  });

  it('keeps the answers and allows a retry when submission fails', async () => {
    const user = userEvent.setup();
    submitApplication.mockRejectedValueOnce(new Error('offline'));
    await openForm();
    await fillRequired(user);
    await user.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not submit your application/i);
    expect(nameInput()).toHaveValue('  Ada Lovelace ');
    expect(submitButton()).toBeEnabled();

    await user.click(submitButton());
    expect(await screen.findByRole('heading', { name: 'Application submitted successfully!' })).toBeInTheDocument();
    expect(submitApplication).toHaveBeenCalledTimes(2);
  });

  describe('the Talent Pool choice', () => {
    it('starts unticked, and is sent as no when left alone', async () => {
      const user = userEvent.setup();
      await openForm();
      expect(talentPoolBox()).not.toBeChecked();
      await fillRequired(user);
      await user.click(submitButton());
      await screen.findByRole('heading', { name: 'Application submitted successfully!' });
      expect(submitApplication).toHaveBeenCalledWith('job-1', expect.objectContaining({ includeInTalentPool: false }), CV);
    });

    it('is sent as yes when ticked', async () => {
      const user = userEvent.setup();
      await openForm();
      await fillRequired(user);
      await user.click(talentPoolBox());
      await user.click(submitButton());
      await screen.findByRole('heading', { name: 'Application submitted successfully!' });
      expect(submitApplication).toHaveBeenCalledWith('job-1', expect.objectContaining({ includeInTalentPool: true }), CV);
    });

    it('tells someone already in the pool that leaving it unticked does not remove them', async () => {
      signInWith({ ...PROFILE, inTalentPool: true });
      await openForm();
      await waitFor(() => expect(talentPoolBox()).toHaveAccessibleDescription(/already in the Talent Pool/));
      expect(talentPoolBox()).not.toBeChecked();
    });

    it('says so when their CV could not be kept out of the pool', async () => {
      const user = userEvent.setup();
      submitApplication.mockResolvedValue({ ...RESPONSE, leftInTalentPool: true });
      await openForm();
      await fillRequired(user);
      await user.click(submitButton());
      expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t keep your CV out of the pool/);
      expect(screen.getByRole('link', { name: 'My profile' })).toHaveAttribute('href', '/profile');
    });
  });

  it('offers the CV on the profile, so a new one is optional', async () => {
    const user = userEvent.setup();
    signInWith({ ...PROFILE, inTalentPool: true, cv: { fileName: 'saved-cv.pdf', sizeBytes: 2048, url: null } });
    await openForm();
    await waitFor(() => expect(resumeInput()).toHaveAccessibleDescription(/We’ll send saved-cv\.pdf/));
    expect(resumeInput()).toHaveAttribute('aria-required', 'false');
    await user.type(phoneInput(), '0771234567');
    await user.click(consentBox());
    await user.click(submitButton());
    await screen.findByRole('heading', { name: 'Application submitted successfully!' });
    expect(submitApplication).toHaveBeenCalledWith('job-1', expect.anything(), null);
  });

  it('still asks for a CV when the profile cannot be read', async () => {
    const user = userEvent.setup();
    signInWith(PROFILE);
    candidatesApi.getMine.mockRejectedValue(axiosError(500));
    await openForm();
    await user.click(submitButton());
    expect(resumeInput()).toHaveAccessibleDescription('Upload your resume or CV.');
  });

  it('says they have already applied, with the way to their applications', async () => {
    const user = userEvent.setup();
    submitApplication.mockRejectedValue(new ApplyError('already-applied'));
    await openForm();
    await fillRequired(user);
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/already applied for this job/i);
    expect(screen.getByRole('link', { name: 'See your applied jobs' })).toHaveAttribute('href', '/applications');
  });

  it('says the deadline has passed, in the server’s own sentence', async () => {
    const user = userEvent.setup();
    submitApplication.mockRejectedValue(axiosError(422, 'Applications for this vacancy closed on 1 December 2026.'));
    await openForm();
    await fillRequired(user);
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Applications for this vacancy closed on 1 December 2026.');
  });

  it('goes back to the job without submitting on Cancel', async () => {
    const user = userEvent.setup();
    await openForm();
    await user.type(nameInput(), 'Ada');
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
