import type {
  CandidateCvDetailsResponse,
  CvEducationItem,
  CvExperienceItem,
  UpdateCandidateCvDetailsRequest,
} from '../api/types';

export const NOT_FOUND_TEXT = 'Not found';

/** Renders a missing or blank scalar value as `"Not found"`. */
export function formatCvValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return NOT_FOUND_TEXT;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? NOT_FOUND_TEXT : trimmed;
  }
  return String(value);
}

export interface CvDetailsDraft {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  summary: string;
  experienceYears: number | null;
  skills: string;
  certifications: string;
  languages: string;
  experience: CvExperienceItem[];
  education: CvEducationItem[];
}

export interface CvDetailsErrors {
  email?: string;
  experienceYears?: string;
}

const cleanNullable = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

const splitLines = (value: string): string[] =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');

export function toCvDetailsDraft(details: CandidateCvDetailsResponse): CvDetailsDraft {
  return {
    fullName: details.fullName ?? '',
    email: details.email ?? '',
    phone: details.phone ?? '',
    location: details.location ?? '',
    summary: details.summary ?? '',
    experienceYears: details.experienceYears ?? null,
    skills: details.skills.join(', '),
    certifications: details.certifications.join(', '),
    languages: details.languages.join(', '),
    experience: details.experience.map((item) => ({ ...item })),
    education: details.education.map((item) => ({ ...item })),
  };
}

export function toCvDetailsRequest(draft: CvDetailsDraft, version: number): UpdateCandidateCvDetailsRequest {
  return {
    version,
    fullName: cleanNullable(draft.fullName),
    email: cleanNullable(draft.email),
    phone: cleanNullable(draft.phone),
    location: cleanNullable(draft.location),
    summary: cleanNullable(draft.summary),
    experienceYears: draft.experienceYears,
    skills: splitLines(draft.skills),
    certifications: splitLines(draft.certifications),
    languages: splitLines(draft.languages),
    experience: draft.experience,
    education: draft.education,
  };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateCvDetailsDraft(draft: CvDetailsDraft): CvDetailsErrors {
  const errors: CvDetailsErrors = {};
  const email = draft.email.trim();
  if (email !== '' && !EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (draft.experienceYears !== null && (draft.experienceYears < 0 || draft.experienceYears > 70)) {
    errors.experienceYears = 'Experience must be between 0 and 70 years.';
  }
  return errors;
}
