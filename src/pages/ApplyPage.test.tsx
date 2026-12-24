import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobApplicationResponse, JobDetail } from '../api/types';
import { authContextMock, LocationProbe, makeUser, setAuth } from '../test/authHarness';

vi.mock('../auth/AuthContext', () => authContextMock);
vi.mock('../api/publicJobs', () => ({ getPublicJob: vi.fn(), listPublicJobs: vi.fn() }));
vi.mock('../api/applications', () => ({ submitApplication: vi.fn() }));

const { getPublicJob } = vi.mocked(await import('../api/publicJobs'));
const { submitApplication } = vi.mocked(await import('../api/applications'));
const { ApplyPage } = await import('./ApplyPage');
const { JobDetailPage } = await import('./JobDetailPage');

const JOB: JobDetail = {
  id: 'job-1',
  title: 'Senior Frontend Engineer',
  companyName: 'Demo Company',
  employmentType: 'FULL_TIME',
  workplaceType: 'HYBRID',
};
const RESPONSE: JobApplicationResponse = { id: 'app-123', jobId: 'job-1', status: 'APPLIED', createdAt: '2026-09-30T10:00:00Z' };
const CANDIDATE = makeUser({ role: 'CANDIDATE', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' });
const JOB_PATH = '/jobs/senior-frontend-engineer-demo-company';

/** Shows where the login page was told to return to. */
function LoginProbe() {
  return <p>login, then {(useLocation().state as { from?: string } | null)?.from}</p>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationProbe />
      <Routes>
        <Route path="/login" element={<LoginProbe />} />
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

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(resumeInput(), CV);
  await user.click(consentBox());
}

beforeEach(() => {
  setAuth({ user: CANDIDATE, initializing: false });
  getPublicJob.mockReset().mockResolvedValue(JOB);
  submitApplication.mockReset().mockResolvedValue(RESPONSE);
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
    expect(resumeInput()).toHaveAttribute('aria-required', 'true');
    expect(consentBox()).toHaveAttribute('aria-required', 'true');
    expect(submitButton()).toHaveTextContent('Submit Application');
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', JOB_PATH);
  });

  it('applies with the details of the signed-in candidate, and asks for nothing it would not send', async () => {
    await openForm();
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'profile' })).toHaveAttribute('href', '/profile');
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });

  it('asks a visitor to sign in first, then brings them back to this form', async () => {
    setAuth({ user: null });
    renderAt(`${JOB_PATH}/apply`);
    expect(await screen.findByText(`login, then ${JOB_PATH}/apply`)).toBeInTheDocument();
    expect(submitApplication).not.toHaveBeenCalled();
  });

  it('waits for the session to be restored before asking anyone to sign in', async () => {
    setAuth({ user: null, initializing: true });
    renderAt(`${JOB_PATH}/apply`);
    await screen.findByRole('link', { name: 'Back to job' });
    expect(screen.queryByText(/login, then/)).toBeNull();
  });

  it('tells a company user why they cannot apply', async () => {
    setAuth({ user: makeUser({ role: 'COMPANY_ADMIN' }) });
    await openForm();
    expect(screen.getByRole('status')).toHaveTextContent(/signed in with a company account/i);
    expect(screen.queryByRole('button', { name: /submit application/i })).toBeNull();
  });

  it('shows what is missing and focuses the first problem instead of submitting', async () => {
    const user = userEvent.setup();
    await openForm();
    await user.click(submitButton());
    expect(submitApplication).not.toHaveBeenCalled();
    expect(resumeInput()).toHaveFocus();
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
    expect(resumeInput()).toHaveAccessibleDescription('PDF, DOC or DOCX, up to 5.0 MB.');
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
    expect(resumeInput()).toHaveAccessibleDescription('Upload a PDF, DOC or DOCX file.');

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
    await user.click(submitButton());
    expect(consentBox()).toHaveAttribute('aria-invalid', 'true');
    await user.click(consentBox());
    expect(consentBox()).not.toHaveAttribute('aria-invalid');
  });

  it('submits once and replaces the form with the confirmation', async () => {
    const user = userEvent.setup();
    await openForm();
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
    let resolve!: (value: JobApplicationResponse) => void;
    submitApplication.mockReturnValue(new Promise((r) => (resolve = r)));
    await openForm();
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
    await openForm();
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
