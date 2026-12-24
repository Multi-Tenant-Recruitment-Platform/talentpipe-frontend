import { invalidPhone } from '../dashboard/companyProfile';

/**
 * What a candidate gives when applying: a CV and their agreement. Their name,
 * email and phone come from their profile, and the phone number is asked for
 * only when the profile has none. The backend keeps nothing else, so the form
 * does not ask for anything else.
 */
export interface ApplicationFormValues {
  /** Used only when the profile has no phone number. */
  phone: string;
  resume: File | null;
  consent: boolean;
}

export type ApplicationField = keyof ApplicationFormValues;
export type ApplicationErrors = Partial<Record<ApplicationField, string>>;

/** Order used to focus the first invalid field — the order they appear on the page. */
export const APPLICATION_FIELDS: ApplicationField[] = ['phone', 'resume', 'consent'];

export const EMPTY_APPLICATION: ApplicationFormValues = { phone: '', resume: null, consent: false };

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
/** Checked by extension: browsers report an empty or generic MIME type for .doc on some systems. */
const RESUME_EXTENSIONS = ['.pdf', '.doc', '.docx'];
export const RESUME_ACCEPT = [
  ...RESUME_EXTENSIONS,
  'application/pdf',
  'application/msword',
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
  if (!RESUME_EXTENSIONS.some((ext) => name.endsWith(ext))) return 'Upload a PDF, DOC or DOCX file.';
  if (file.size === 0) return 'This file is empty. Choose another one.';
  if (file.size > MAX_RESUME_BYTES) return `Keep your file under ${formatFileSize(MAX_RESUME_BYTES)}.`;
  return undefined;
}

/** `needsPhone`: the profile has no number, so the form is asking for one. */
export function validateApplication(values: ApplicationFormValues, needsPhone: boolean): ApplicationErrors {
  const errors: ApplicationErrors = {};
  if (needsPhone) {
    const phone = values.phone.trim();
    if (!phone) errors.phone = 'Enter your phone number.';
    else if (invalidPhone(phone)) errors.phone = 'Enter a valid phone number, like +94 77 123 4567.';
  }
  const resumeError = validateResume(values.resume);
  if (resumeError) errors.resume = resumeError;
  if (!values.consent) errors.consent = 'Agree to this so the hiring team can review your application.';
  return errors;
}
