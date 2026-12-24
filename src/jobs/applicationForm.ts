import type { JobApplicationRequest, MyCandidateProfileResponse } from '../api/types';

/**
 * What the candidate fills in to apply. Only what reaches the server is asked
 * for: it takes their name, email and phone from the profile, and has nowhere
 * to store a cover letter, location or career details yet.
 */
export interface ApplicationFormValues {
  /** "Include my CV in the Talent Pool". Starts unticked: joining is the candidate's own choice. */
  includeInTalentPool: boolean;
  resume: File | null;
  consent: boolean;
}

export type ApplicationField = keyof ApplicationFormValues;
export type ApplicationErrors = Partial<Record<ApplicationField, string>>;

/** Order used to focus the first invalid field — the order they appear on the page. */
export const APPLICATION_FIELDS: ApplicationField[] = ['includeInTalentPool', 'resume', 'consent'];

export const INITIAL_APPLICATION: ApplicationFormValues = { includeInTalentPool: false, resume: null, consent: false };

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
/**
 * What the server stores. Checked by extension: browsers report an empty MIME
 * type for .docx on some systems.
 */
const RESUME_EXTENSIONS = ['.pdf', '.docx'];
export const RESUME_ACCEPT = [
  ...RESUME_EXTENSIONS,
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
].join(',');

/** "1.2 MB" / "340 KB" — for showing the chosen file back to the candidate. */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function validateResume(file: File | null): string | undefined {
  if (!file) return 'Upload your resume or CV.';
  const name = file.name.toLowerCase();
  if (!RESUME_EXTENSIONS.some((ext) => name.endsWith(ext))) return 'Upload a PDF or DOCX file.';
  if (file.size === 0) return 'This file is empty. Choose another one.';
  if (file.size > MAX_RESUME_BYTES) return `Keep your file under ${formatFileSize(MAX_RESUME_BYTES)}.`;
  return undefined;
}

type ProfileCv = Pick<MyCandidateProfileResponse, 'inTalentPool' | 'cv'>;

/** The server keeps CVs for Talent Pool members only, so one can be added by a member or by joining. */
export function canAttachCv(values: ApplicationFormValues, profile: ProfileCv): boolean {
  return profile.inTalentPool || values.includeInTalentPool;
}

/** A CV is needed where one can be added, unless the profile already holds one to send. */
function resumeError(values: ApplicationFormValues, profile: ProfileCv): string | undefined {
  if (!canAttachCv(values, profile)) return undefined;
  if (!values.resume && profile.cv) return undefined;
  return validateResume(values.resume);
}

export function validateApplication(values: ApplicationFormValues, profile: ProfileCv): ApplicationErrors {
  const errors: ApplicationErrors = {};
  const resume = resumeError(values, profile);
  if (resume) errors.resume = resume;
  if (!values.consent) errors.consent = 'Agree to this so the hiring team can review your application.';
  return errors;
}

/** Only call on values that passed {@link validateApplication}. */
export function toApplicationRequest(values: ApplicationFormValues): JobApplicationRequest {
  return { consentGiven: true, includeInTalentPool: values.includeInTalentPool };
}
