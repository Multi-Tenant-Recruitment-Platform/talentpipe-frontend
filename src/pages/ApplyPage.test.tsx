import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CandidateApplicationResponse, JobDetail, MyCandidateProfileResponse } from '../api/types';
import { authContextMock, LocationProbe, makeUser, setAuth } from '../test/authHarness';
import { axiosError } from '../test/http';
import { formatCalendarDate } from '../utils/format';

const login = vi.fn();
vi.mock('../auth/AuthContext', () => ({ ...authContextMock, useAuth: () => ({ ...authContextMock.useAuth(), login }) }));
vi.mock('../api/publicJobs', () => ({ getPublicJob: vi.fn(), listPublicJobs: vi.fn() }));
vi.mock('../api/applications', () => ({ submitApplication: vi.fn() }));
vi.mock('../api/candidates', () => ({ candidatesApi: { getMine: vi.fn(), saveMine: vi.fn() } }));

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
const CANDIDATE = makeUser({ role: 'CANDIDATE', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' });
const PROFILE: MyCandidateProfileResponse = {
  id: 'c-1',
  fullName: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: '+94 77 123 4567',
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
const consentBox = () => screen.getByRole('checkbox', { name: /I agree to Demo Company/ });
const CV = new File(['%PDF-1.7'], 'ada-cv.pdf', { type: 'application/pdf' });
const submitButton = () => screen.getByRole('button', { name: /submit application|submitting/i });

async function openForm() {
  renderAt(`${JOB_PATH}/apply`);
  await screen.findByRole('heading', { level: 1, name: JOB.title });
}

/** The form appears once the profile it is sent with has loaded. */
async function openLoadedForm() {
  await openForm();
  await screen.findByRole('button', { name: /submit application/i });
}

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(resumeInput(), CV);
  await user.click(consentBox());
}

beforeEach(() => {
  setAuth({ user: CANDIDATE, initializing: false });
  getPublicJob.mockReset().mockResolvedValue(JOB);
  submitApplication.mockReset().mockResolvedValue(RESPONSE);
  candidatesApi.getMine.mockReset().mockResolvedValue(PROFILE);
  candidatesApi.saveMine.mockReset();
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
  it('shows the selected job clearly with the form and its actions', async () => {
    await openLoadedForm();
    expect(screen.getByText('Demo Company')).toBeInTheDocument();
    expect(resumeInput()).toHaveAttribute('aria-required', 'true');
    expect(consentBox()).toHaveAttribute('aria-required', 'true');
    expect(submitButton()).toHaveTextContent('Submit Application');
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', JOB_PATH);
  });

  it('applies with the details of the signed-in candidate, and asks for nothing it would not send', async () => {
    await openLoadedForm();
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(screen.getByText('+94 77 123 4567')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'profile' })).toHaveAttribute('href', '/profile');
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });

  it('shows what is missing and focuses the first problem instead of submitting', async () => {
    const user = userEvent.setup();
    await openLoadedForm();
    await user.click(submitButton());
    expect(submitApplication).not.toHaveBeenCalled();
    expect(resumeInput()).toHaveFocus();
    expect(resumeInput()).toHaveAccessibleDescription('Upload your resume or CV.');
    expect(consentBox()).toHaveAttribute('aria-invalid', 'true');
  });

  it('focuses the resume when it is the only thing missing', async () => {
    const user = userEvent.setup();
    await openLoadedForm();
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Remove ada-cv.pdf' }));
    await user.click(submitButton());
    expect(submitApplication).not.toHaveBeenCalled();
    expect(resumeInput()).toHaveFocus();
  });

  it('shows the chosen resume and lets the candidate remove it', async () => {
    const user = userEvent.setup();
    await openLoadedForm();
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
    await openLoadedForm();
    await user.upload(resumeInput(), new File(['png'], 'photo.png', { type: 'image/png' }));
    expect(resumeInput()).toHaveAttribute('aria-invalid', 'true');
    expect(resumeInput()).toHaveAccessibleDescription('Upload a PDF or DOCX file.');

    await user.upload(resumeInput(), CV);
    expect(resumeInput()).not.toHaveAttribute('aria-invalid');
  });

  it('accepts a resume dropped onto the upload area', async () => {
    await openLoadedForm();
    fireEvent.drop(screen.getByText('Choose a file'), { dataTransfer: { files: [CV] } });
    expect(await screen.findByText('ada-cv.pdf')).toBeInTheDocument();
  });

  it('re-checks a field as it is corrected after a failed attempt', async () => {
    const user = userEvent.setup();
    await openLoadedForm();
    await user.click(submitButton());
    expect(consentBox()).toHaveAttribute('aria-invalid', 'true');
    await user.click(consentBox());
    expect(consentBox()).not.toHaveAttribute('aria-invalid');
  });

  it('submits once and replaces the form with the confirmation', async () => {
    const user = userEvent.setup();
    await openLoadedForm();
    await fillRequired(user);
    await user.click(submitButton());

    const heading = await screen.findByRole('heading', { name: 'Application submitted successfully!' });
    expect(heading).toHaveFocus();
    expect(submitApplication).toHaveBeenCalledTimes(1);
    expect(submitApplication).toHaveBeenCalledWith('job-1', CV);
    expect(screen.getByText('app-123')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit application/i })).toBeNull();
    expect(screen.getByRole('link', { name: 'Browse more jobs' })).toHaveAttribute('href', '/');
  });

  it('ignores repeat submits while one is in flight and locks the form', async () => {
    const user = userEvent.setup();
    let resolve!: (value: CandidateApplicationResponse) => void;
    submitApplication.mockReturnValue(new Promise((r) => (resolve = r)));
    await openLoadedForm();
    await fillRequired(user);

    await user.click(submitButton());
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveTextContent('Submitting…');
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
    await openLoadedForm();
    await fillRequired(user);
    await user.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not submit your application/i);
    expect(screen.getByText('ada-cv.pdf')).toBeInTheDocument();
    expect(consentBox()).toBeChecked();
    expect(submitButton()).toBeEnabled();

    await user.click(submitButton());
    expect(await screen.findByRole('heading', { name: 'Application submitted successfully!' })).toBeInTheDocument();
    expect(submitApplication).toHaveBeenCalledTimes(2);
  });

  it('offers a retry when the profile cannot be loaded', async () => {
    const user = userEvent.setup();
    candidatesApi.getMine.mockRejectedValueOnce(new Error('offline'));
    await openForm();
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load your profile/i);
    expect(screen.queryByRole('button', { name: /submit application/i })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('+94 77 123 4567')).toBeInTheDocument();
  });

  it('sends the CV on the profile when no other is chosen', async () => {
    const user = userEvent.setup();
    candidatesApi.getMine.mockResolvedValue({
      ...PROFILE,
      inTalentPool: true,
      cv: { fileName: 'saved-cv.pdf', sizeBytes: 2048, url: null },
    });
    await openLoadedForm();
    expect(resumeInput()).toHaveAccessibleDescription(/We'll send saved-cv\.pdf from your profile/);
    expect(resumeInput()).toHaveAttribute('aria-required', 'false');
    await user.click(consentBox());
    await user.click(submitButton());
    expect(await screen.findByRole('heading', { name: 'Application submitted successfully!' })).toBeInTheDocument();
    expect(submitApplication).toHaveBeenCalledWith('job-1', null);
  });

  it('sends someone who has already applied to their applications', async () => {
    const user = userEvent.setup();
    submitApplication.mockRejectedValue(axiosError(409));
    await openLoadedForm();
    await fillRequired(user);
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/already applied for this job/i);
    expect(screen.getByRole('link', { name: 'See your applied jobs' })).toHaveAttribute('href', '/applications');
  });

  it('shows a passed deadline as a readable date', async () => {
    const user = userEvent.setup();
    submitApplication.mockRejectedValue(axiosError(422, 'Applications for this vacancy closed on 2026-12-01.'));
    await openLoadedForm();
    await fillRequired(user);
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      `Applications for this vacancy closed on ${formatCalendarDate('2026-12-01')}.`,
    );
  });

  it('goes back to the job without submitting on Cancel', async () => {
    const user = userEvent.setup();
    await openLoadedForm();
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

describe('a candidate with no phone number on their profile', () => {
  const NO_PHONE = { ...PROFILE, phone: null, inTalentPool: true };
  const phoneInput = () => screen.getByRole('textbox', { name: /phone number/i });

  beforeEach(() => {
    candidatesApi.getMine.mockResolvedValue(NO_PHONE);
    candidatesApi.saveMine.mockResolvedValue({ ...NO_PHONE, phone: '+94 71 555 0000' });
  });

  it('is asked for one before anything is sent', async () => {
    const user = userEvent.setup();
    await openLoadedForm();
    await fillRequired(user);
    await user.click(submitButton());

    expect(phoneInput()).toHaveFocus();
    expect(phoneInput()).toHaveAccessibleDescription('Enter your phone number.');
    expect(candidatesApi.saveMine).not.toHaveBeenCalled();
    expect(submitApplication).not.toHaveBeenCalled();
  });

  it('has it saved to the profile first, with the rest of the profile unchanged', async () => {
    const user = userEvent.setup();
    await openLoadedForm();
    await user.type(phoneInput(), '+94 71 555 0000');
    await fillRequired(user);
    await user.click(submitButton());

    expect(await screen.findByRole('heading', { name: 'Application submitted successfully!' })).toBeInTheDocument();
    expect(Object.fromEntries(candidatesApi.saveMine.mock.calls[0][0])).toEqual({
      fullName: 'Ada Lovelace',
      email: 'ada@example.com',
      phone: '+94 71 555 0000',
      identityCardNumber: '200012345678',
      addToTalentPool: 'true',
    });
    expect(candidatesApi.saveMine.mock.invocationCallOrder[0]).toBeLessThan(
      submitApplication.mock.invocationCallOrder[0],
    );
  });

  it('is told the application was not sent when the number cannot be saved', async () => {
    const user = userEvent.setup();
    candidatesApi.saveMine.mockRejectedValue(new Error('offline'));
    await openLoadedForm();
    await user.type(phoneInput(), '+94 71 555 0000');
    await fillRequired(user);
    await user.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save your phone number, so your application was not sent/i);
    expect(submitApplication).not.toHaveBeenCalled();
    expect(phoneInput()).toHaveValue('+94 71 555 0000');
    expect(submitButton()).toBeEnabled();
  });

  it('does not save the number again when only the application has to be retried', async () => {
    const user = userEvent.setup();
    submitApplication.mockRejectedValueOnce(new Error('offline'));
    await openLoadedForm();
    await user.type(phoneInput(), '+94 71 555 0000');
    await fillRequired(user);
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not submit your application/i);
    expect(screen.getByText('+94 71 555 0000')).toBeInTheDocument();

    await user.click(submitButton());
    expect(await screen.findByRole('heading', { name: 'Application submitted successfully!' })).toBeInTheDocument();
    expect(candidatesApi.saveMine).toHaveBeenCalledTimes(1);
  });
});
