import { ArrowRightOutlined, CloseOutlined, FileOutlined, UploadOutlined } from '@ant-design/icons';
import { Checkbox, Input, Typography } from 'antd';
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { submitApplication } from '../../api/applications';
import { candidatesApi } from '../../api/candidates';
import { apiErrorMessage } from '../../api/client';
import type { CandidateApplicationResponse, JobSummary, MyCandidateProfileResponse } from '../../api/types';
import { savePhone } from '../../candidate/savePhone';
import { describeApplyError, type ApplyFailure } from '../../jobs/applyErrors';
import {
  APPLICATION_FIELDS,
  EMPTY_APPLICATION,
  MAX_RESUME_BYTES,
  RESUME_ACCEPT,
  formatFileSize,
  needsPhone,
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

/**
 * Application form for one vacancy, shown once the candidate's profile is
 * known: their details are sent from it, and it decides whether a phone number
 * still has to be asked for.
 */
export function ApplicationForm({
  job,
  onSubmitted,
}: Readonly<{ job: JobSummary; onSubmitted: (application: CandidateApplicationResponse) => void }>) {
  const [profile, setProfile] = useState<MyCandidateProfileResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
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
  }, [attempt]);

  if (profile) {
    return <ApplicationFields job={job} profile={profile} onProfileSaved={setProfile} onSubmitted={onSubmitted} />;
  }
  if (!loadFailed) return <JobLoading />;
  return (
    <JobLoadError
      message="We could not load your profile, which your application is sent with."
      onRetry={() => {
        setLoadFailed(false);
        setAttempt((n) => n + 1);
      }}
    />
  );
}

/**
 * The form itself. Submitting locks the whole form, and a
 * second submit while one is in flight is ignored, so double clicks and Enter
 * presses cannot send the application twice.
 */
function ApplicationFields({
  job,
  profile,
  onProfileSaved,
  onSubmitted,
}: Readonly<{
  job: JobSummary;
  profile: MyCandidateProfileResponse;
  onProfileSaved: (profile: MyCandidateProfileResponse) => void;
  onSubmitted: (application: CandidateApplicationResponse) => void;
}>) {
  const askPhone = needsPhone(profile);
  const savedCv = profile.cv;
  const [values, setValues] = useState<ApplicationFormValues>(EMPTY_APPLICATION);
  const [errors, setErrors] = useState<ApplicationErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<ApplyFailure | null>(null);
  const inFlight = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);

  // The message sits above the form; bring it to the candidate, who is at the button below.
  useEffect(() => {
    if (submitError) errorRef.current?.scrollIntoView?.({ block: 'center' });
  }, [submitError]);

  const describedBy = (name: ApplicationField, hasHint = false) => {
    if (errors[name]) return `${fieldId(name)}-error`;
    return hasHint ? `${fieldId(name)}-hint` : undefined;
  };

  const update = (next: ApplicationFormValues) => {
    setValues(next);
    if (attempted) setErrors(validateApplication(next, profile));
  };

  const setResume = (resume: File | null) => {
    const next = { ...values, resume };
    setValues(next);
    // A wrong file type or size is reported as soon as it is picked, not only on submit.
    if (attempted) setErrors(validateApplication(next, profile));
    else setErrors((current) => ({ ...current, resume: resume ? validateResume(resume) : undefined }));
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
    // The hiring team reads the number from the profile, so it is saved there first.
    if (askPhone) {
      try {
        onProfileSaved(await savePhone(values.phone));
      } catch (err) {
        const reason = apiErrorMessage(err, 'Please check your connection and try again.');
        setSubmitError({
          message: `We could not save your phone number, so your application was not sent. ${reason}`,
        });
        inFlight.current = false;
        setSubmitting(false);
        return;
      }
    }
    try {
      // Without a new file, the CV on the profile is sent; validateApplication made sure there is one.
      onSubmitted(await submitApplication(job.id, values.resume));
    } catch (err) {
      setSubmitError(describeApplyError(err));
      inFlight.current = false;
      setSubmitting(false);
    }
  }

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
              These come from your{' '}
              <Link to="/profile" className="font-semibold">
                profile
              </Link>
              .
            </p>
            <div className="ml-11 rounded-xl border border-slate-200 bg-canvas p-4">
              <p className="m-0 font-semibold text-slate-900 [overflow-wrap:anywhere]">
                {profile.fullName}
              </p>
              <p className="m-0 mt-0.5 text-small text-slate-600 [overflow-wrap:anywhere]">{profile.email}</p>
              {!askPhone && <p className="m-0 mt-0.5 text-small text-slate-600">{profile.phone}</p>}
            </div>
            {askPhone && (
              <Field
                id={fieldId('phone')}
                label="Phone number"
                required
                error={errors.phone}
                hint={`So ${job.companyName} can reach you. We'll add it to your profile.`}
                className="mt-5 ml-11"
              >
                <Input
                  id={fieldId('phone')}
                  name="phone"
                  type="tel"
                  size="large"
                  maxLength={20}
                  autoComplete="tel"
                  placeholder="+94 77 123 4567"
                  value={values.phone}
                  onChange={(event) => update({ ...values, phone: event.target.value })}
                  disabled={submitting}
                  aria-required="true"
                  aria-invalid={errors.phone ? true : undefined}
                  aria-describedby={describedBy('phone', true)}
                />
              </Field>
            )}
          </fieldset>

          <StepRule />

          <fieldset className={step}>
            <legend className={stepLegend}>
              <StepNumber n={2} />
              Your CV
            </legend>
            <p className={stepNote}>This is what your application is assessed on.</p>
            <Field
              id="application-resume"
              label="Resume / CV"
              required={!savedCv}
              error={errors.resume}
              hint={
                savedCv
                  ? `We'll send ${savedCv.fileName} from your profile. To send another with this application, choose a PDF or DOCX up to ${formatFileSize(MAX_RESUME_BYTES)}.`
                  : `PDF or DOCX, up to ${formatFileSize(MAX_RESUME_BYTES)}.`
              }
            >
              <ResumePicker
                id={fieldId('resume')}
                file={values.resume}
                required={!savedCv}
                invalid={Boolean(errors.resume)}
                describedBy={describedBy('resume', true)}
                onChange={setResume}
              />
            </Field>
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
              aria-describedby={describedBy('consent')}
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
          <Button
            type="submit"
            variant="primary"
            disabled={submitting}
            className="h-11 rounded-pill px-6 shadow-primary"
          >
            {submitting ? 'Submitting…' : 'Submit Application'}
            {!submitting && <ArrowRightOutlined aria-hidden className="text-[14px]" />}
          </Button>
        </div>
      </form>
  );
}
