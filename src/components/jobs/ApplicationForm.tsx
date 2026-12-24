import { ArrowRightOutlined, CloseOutlined, FileOutlined, UploadOutlined } from '@ant-design/icons';
import { Checkbox, Typography } from 'antd';
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { MOCK_APPLICATIONS, submitApplication } from '../../api/applications';
import { candidatesApi } from '../../api/candidates';
import type { CandidateApplicationResponse, JobSummary, MyCandidateProfileResponse, UserResponse } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { describeApplyError, type ApplyFailure } from '../../jobs/applyErrors';
import {
  APPLICATION_FIELDS,
  INITIAL_APPLICATION,
  MAX_RESUME_BYTES,
  RESUME_ACCEPT,
  canAttachCv,
  formatFileSize,
  toApplicationRequest,
  validateApplication,
  validateResume,
  type ApplicationErrors,
  type ApplicationField,
  type ApplicationFormValues,
} from '../../jobs/applicationForm';
import { jobPath } from '../../jobs/jobPaths';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { FieldError } from '../ui/FieldError';
import { CompanyMark } from './JobParts';
import { JobLoadError, JobLoading } from './JobStates';
import { detailGrid } from '../ui/classes';
import { heroChip } from './HeroBand';
import { employmentTypeLabel, workplaceTypeLabel } from '../../jobs/jobLabels';

const fieldId = (name: ApplicationField) => `application-${name}`;

function RequiredMark() {
  return (
    <span aria-hidden="true" className="ml-0.5 text-error-text">
      *
    </span>
  );
}

function Field({
  id,
  label,
  required = false,
  error,
  hint,
  className,
  children,
}: Readonly<{ id: string; label: string; required?: boolean; error?: string; hint?: ReactNode; className?: string; children: ReactNode }>) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-small font-semibold text-slate-800">
        {label}
        {required && <RequiredMark />}
      </label>
      {children}
      {error ? (
        <FieldError id={`${id}-error`}>{error}</FieldError>
      ) : (
        hint && (
          <Typography.Text
            id={`${id}-hint`}
            type="secondary"
            className="mt-1.5 block text-caption"
          >
            {hint}
          </Typography.Text>
        )
      )}
    </div>
  );
}

/**
 * File input for the CV. The real input stays in the tab order (visually
 * hidden) so keyboard and screen-reader users get the native picker; the
 * visible drop zone and file card are pointer conveniences on top of it.
 */
function ResumePicker({
  id,
  file,
  required,
  invalid,
  describedBy,
  onChange,
}: Readonly<{ id: string; file: File | null; required: boolean; invalid: boolean; describedBy?: string; onChange: (file: File | null) => void }>) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  // Inherits the surrounding fieldset's disabled state while submitting.
  const isDisabled = () => inputRef.current?.matches(':disabled') ?? false;

  const choose = (next: File | null) => {
    // Cleared every time so picking the same file again after removing it still fires a change.
    if (inputRef.current) inputRef.current.value = '';
    onChange(next);
  };
  const openPicker = () => {
    if (!isDisabled()) inputRef.current?.click();
  };
  const onDragOver = (event: DragEvent) => {
    event.preventDefault();
    if (!isDisabled()) setDragging(true);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files[0];
    if (dropped && !isDisabled()) choose(dropped);
  };

  let tone = 'border-primary-200 bg-primary-50/40 hover:border-primary-500 hover:bg-primary-50';
  if (dragging) tone = 'border-primary-600 bg-primary-50';
  else if (invalid) tone = 'border-error bg-error-bg/40';

  return (
    <div onDragOver={onDragOver} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      <input
        ref={inputRef}
        id={id}
        name="resume"
        type="file"
        accept={RESUME_ACCEPT}
        aria-required={required}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => choose(event.target.files?.[0] ?? null)}
        className="sr-only"
      />
      {file ? (
        <div
          className={`flex items-center gap-3 rounded-2xl border bg-surface p-3 pl-4 ${
            invalid ? 'border-error bg-error-bg/40' : 'border-slate-200'
          }`}
        >
          <span aria-hidden="true" className="grid size-11 flex-none place-items-center rounded-xl bg-primary-50 text-primary-600">
            <FileOutlined className="text-[20px]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="m-0 truncate font-semibold text-slate-900">{file.name}</p>
            <p className="m-0 text-caption text-slate-500">{formatFileSize(file.size)}</p>
          </div>
          <Button variant="ghost" size="sm" onClick={openPicker}>
            Replace
          </Button>
          <Button variant="ghost" size="sm" onClick={() => choose(null)} aria-label={`Remove ${file.name}`}>
            <CloseOutlined aria-hidden className="text-[16px]" />
          </Button>
        </div>
      ) : (
        // Pointer-only shortcut to the input above, which carries the accessible name.
        <div
          aria-hidden="true"
          onClick={openPicker}
          className={`flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors duration-(--tp-motion-fast) ${tone}`}
        >
          <span className="grid size-12 place-items-center rounded-full bg-surface text-primary-600 shadow-sm">
            <UploadOutlined className="text-[20px]" />
          </span>
          <p className="m-0 text-body text-slate-600">
            <strong className="font-semibold text-primary-700">Choose a file</strong> or drag it here
          </p>
        </div>
      )}
    </div>
  );
}

/** One numbered step of the form: a legend with its number, a note, then the fields. */
const step = 'm-0 min-w-0 border-0 p-0';
/**
 * The rule between steps is its own element: a border on the fieldset itself
 * would be drawn through its legend, the way browsers render fieldsets.
 */
const StepRule = () => <hr aria-hidden="true" className="m-0 h-px border-0 bg-slate-200" />;
const stepLegend = 'm-0 flex items-center gap-3 p-0 text-title font-bold text-slate-900';
const stepNote = 'm-0 mt-1.5 mb-5 pl-11 text-small text-slate-500';

function StepNumber({ n }: Readonly<{ n: number }>) {
  return (
    <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-full bg-primary-600 text-small font-bold text-white">
      {n}
    </span>
  );
}

/**
 * The job being applied for, on the dark strip the page opens with. Once the
 * application is sent the confirmation carries the page's h1, so the title
 * steps down to a paragraph (`titleAs`).
 */
export function ApplyHero({ job, titleAs: Title = 'h1' }: Readonly<{ job: JobSummary; titleAs?: 'h1' | 'p' }>) {
  const openings = job.openings ?? 0;
  const chips = [
    job.employmentType && employmentTypeLabel(job.employmentType),
    job.workplaceType && workplaceTypeLabel(job.workplaceType),
    openings >= 2 && `${openings} openings`,
  ].filter((chip): chip is string => Boolean(chip));

  return (
    <header className="flex items-start gap-4 sm:gap-5">
      <span className="flex-none rounded-2xl bg-surface p-1 shadow-lg ring-1 ring-white/10">
        <CompanyMark name={job.companyName} logoUrl={job.companyLogoUrl} size="lg" />
      </span>
      <div className="min-w-0">
        <p className="m-0 text-caption font-bold tracking-caps text-primary-200 uppercase">Apply for</p>
        <Title className="m-0 mt-1 text-heading leading-tight font-bold tracking-display text-white [overflow-wrap:anywhere] sm:text-[34px]">
          {job.title}
        </Title>
        <p className="m-0 mt-1 text-lead font-medium text-slate-300">{job.companyName}</p>
        {chips.length > 0 && (
          <ul className="m-0 mt-4 flex list-none flex-wrap gap-2 p-0">
            {chips.map((chip) => (
              <li key={chip} className={heroChip}>
                {chip}
              </li>
            ))}
          </ul>
        )}
      </div>
    </header>
  );
}

/** One line of the profile details, shown as they will reach the hiring team. */
function ProfileFact({ label, value }: Readonly<{ label: string; value: string | null }>) {
  return (
    <div className="min-w-0">
      <dt className="text-small font-semibold text-slate-800">{label}</dt>
      <dd className="m-0 mt-1 text-body text-slate-700 [overflow-wrap:anywhere]">{value || 'Not added'}</dd>
    </div>
  );
}

/** The mock board has no profile behind it, so the account stands in for one. */
function mockProfile(user: UserResponse | null): MyCandidateProfileResponse {
  return {
    id: user?.id ?? '',
    fullName: user ? `${user.firstName} ${user.lastName}`.trim() : '',
    email: user?.email ?? '',
    phone: null,
    identityCardNumber: null,
    photoUrl: null,
    inTalentPool: false,
    cv: null,
  };
}

/**
 * The application form, once the candidate's profile is known: their details
 * are sent from it, and it decides whether a CV can be added.
 */
export function ApplicationForm({
  job,
  onSubmitted,
}: Readonly<{ job: JobSummary; onSubmitted: (application: CandidateApplicationResponse) => void }>) {
  const { user } = useAuth();
  const [profile, setProfile] = useState(() => (MOCK_APPLICATIONS ? mockProfile(user) : null));
  const [loadFailed, setLoadFailed] = useState(false);
  // Read again after a failed attempt, which may have changed the CV on file.
  const [reads, setReads] = useState(0);
  const readAgain = () => setReads((n) => n + 1);

  useEffect(() => {
    if (MOCK_APPLICATIONS) return undefined;
    let cancelled = false;
    candidatesApi.getMine().then(
      (mine) => {
        if (!cancelled) setProfile(mine);
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [reads]);

  if (profile) return <ApplicationFields job={job} profile={profile} onSubmitted={onSubmitted} onFailed={readAgain} />;
  if (!loadFailed) return <JobLoading />;
  return (
    <JobLoadError
      message="We could not load your profile, which your application is sent with."
      onRetry={() => {
        setLoadFailed(false);
        readAgain();
      }}
    />
  );
}

/**
 * Submitting locks the whole form, and a second submit while one is in flight
 * is ignored, so double clicks and Enter presses cannot send the application twice.
 */
function ApplicationFields({
  job,
  profile,
  onSubmitted,
  onFailed,
}: Readonly<{
  job: JobSummary;
  profile: MyCandidateProfileResponse;
  onSubmitted: (application: CandidateApplicationResponse) => void;
  onFailed: () => void;
}>) {
  const [values, setValues] = useState(INITIAL_APPLICATION);
  const [errors, setErrors] = useState<ApplicationErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<ApplyFailure | null>(null);
  const inFlight = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);

  const savedCv = profile.cv;
  const canAttach = canAttachCv(values, profile);

  // The message sits above the form; bring it to the candidate, who is at the button below.
  useEffect(() => {
    if (submitError) errorRef.current?.scrollIntoView?.({ block: 'center' });
  }, [submitError]);

  const update = (next: ApplicationFormValues) => {
    setValues(next);
    if (attempted) setErrors(validateApplication(next, profile));
  };

  const setResume = (resume: File | null) => {
    update({ ...values, resume });
    // A wrong file type or size is reported as soon as it is picked, not only on submit.
    if (!attempted) setErrors((current) => ({ ...current, resume: resume ? validateResume(resume) : undefined }));
  };

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;

    setAttempted(true);
    const found = validateApplication(values, profile);
    setErrors(found);
    const firstInvalid = APPLICATION_FIELDS.find((name) => found[name]);
    if (firstInvalid) {
      document.getElementById(fieldId(firstInvalid))?.focus();
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      // A file picked before the box was unticked again stays here: it is no longer theirs to send.
      onSubmitted(await submitApplication(job.id, toApplicationRequest(values), canAttach ? values.resume : null));
    } catch (err) {
      setSubmitError(describeApplyError(err));
      onFailed();
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const fileRules = `PDF or DOCX, up to ${formatFileSize(MAX_RESUME_BYTES)}.`;

  return (
    <form
      noValidate
      onSubmit={(e) => void handleSubmit(e)}
      aria-busy={submitting}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-lg"
    >
      <div className="p-6 sm:p-8">
        {submitError && (
          <div ref={errorRef} className="mb-6">
            <Alert tone="error">
              {submitError.message}
              {submitError.link && (
                <>
                  {' '}
                  <Link to={submitError.link.to} className="font-semibold text-inherit underline">
                    {submitError.link.label}
                  </Link>
                </>
              )}
            </Alert>
          </div>
        )}

        <fieldset disabled={submitting} className="m-0 flex min-w-0 flex-col gap-8 border-0 p-0">
          <fieldset className={step}>
            <legend className={stepLegend}>
              <StepNumber n={1} />
              Your details
            </legend>
            <p className={stepNote}>
              Sent to {job.companyName} from your profile. To change them,{' '}
              <Link to="/profile" className="font-semibold">
                edit your profile
              </Link>{' '}
              before you apply.
            </p>
            <dl className={detailGrid}>
              <ProfileFact label="Full name" value={profile.fullName} />
              <ProfileFact label="Email" value={profile.email} />
              <ProfileFact label="Phone number" value={profile.phone} />
            </dl>
          </fieldset>

          <StepRule />

          <fieldset className={step}>
            <legend className={stepLegend}>
              <StepNumber n={2} />
              Your CV
            </legend>
            <p className={stepNote}>The hiring team reads it with your application.</p>
            <div className="flex flex-col gap-5">
              <div className="rounded-xl border border-slate-200 bg-canvas p-4">
                <Checkbox
                  id={fieldId('includeInTalentPool')}
                  name="includeInTalentPool"
                  checked={values.includeInTalentPool}
                  onChange={(event) => update({ ...values, includeInTalentPool: event.target.checked })}
                  disabled={submitting}
                  aria-describedby={`${fieldId('includeInTalentPool')}-hint`}
                >
                  Include my CV in the Talent Pool
                </Checkbox>
                <Typography.Text
                  id={`${fieldId('includeInTalentPool')}-hint`}
                  type="secondary"
                  className="mt-1.5 block pl-7 text-caption"
                >
                  {profile.inTalentPool
                    ? 'You’re already in the Talent Pool. Leaving this unticked doesn’t remove you; you can leave from My profile.'
                    : 'Optional. It lets companies consider you for other roles.'}
                </Typography.Text>
              </div>

              {canAttach ? (
                <Field
                  id={fieldId('resume')}
                  label="Resume / CV"
                  required={!savedCv}
                  error={errors.resume}
                  hint={
                    savedCv
                      ? `We’ll send ${savedCv.fileName} from your profile. To send another, choose a PDF or DOCX up to ${formatFileSize(MAX_RESUME_BYTES)}; it will replace the one on your profile.`
                      : `${fileRules} It will also be saved to your profile.`
                  }
                >
                  <ResumePicker
                    id={fieldId('resume')}
                    file={values.resume}
                    required={!savedCv}
                    invalid={Boolean(errors.resume)}
                    describedBy={`${fieldId('resume')}-${errors.resume ? 'error' : 'hint'}`}
                    onChange={setResume}
                  />
                </Field>
              ) : (
                <Alert tone="info">
                  {savedCv
                    ? `We’ll send ${savedCv.fileName} from your profile.`
                    : 'Your application will be sent without a CV. For now, we can only take a CV that is also in the Talent Pool. To add yours, tick the box above. You can’t add a CV to this application after you submit it.'}
                </Alert>
              )}
            </div>
          </fieldset>

          <div className="rounded-xl border border-slate-200 bg-canvas p-4">
            <Checkbox
              id={fieldId('consent')}
              name="consent"
              checked={values.consent}
              onChange={(event) => update({ ...values, consent: event.target.checked })}
              disabled={submitting}
              aria-required="true"
              aria-invalid={errors.consent ? true : undefined}
              aria-describedby={errors.consent ? `${fieldId('consent')}-error` : undefined}
            >
              I agree to {job.companyName} storing and processing my personal data to assess this application.
              <RequiredMark />
            </Checkbox>
            {errors.consent && <FieldError id={`${fieldId('consent')}-error`}>{errors.consent}</FieldError>}
          </div>
        </fieldset>
      </div>

      <div className="flex flex-col-reverse gap-3 border-t border-slate-200 bg-canvas px-6 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-8">
        <Link
          to={jobPath(job)}
          className="flex h-11 items-center justify-center rounded-pill px-5 font-semibold text-slate-700 no-underline transition-colors hover:bg-sunken hover:text-slate-900"
        >
          Cancel
        </Link>
        <Button type="submit" variant="primary" disabled={submitting} className="h-11 rounded-pill px-6 shadow-primary">
          {submitting ? 'Submitting…' : 'Submit Application'}
          {!submitting && <ArrowRightOutlined aria-hidden className="text-[14px]" />}
        </Button>
      </div>
    </form>
  );
}
