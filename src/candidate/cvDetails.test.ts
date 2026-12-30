import { describe, expect, it } from 'vitest';
import type { CandidateCvDetailsResponse } from '../api/types';
import {
  formatCvValue,
  NOT_FOUND_TEXT,
  toCvDetailsDraft,
  toCvDetailsRequest,
  validateCvDetailsDraft,
} from './cvDetails';

const SAMPLE_DETAILS: CandidateCvDetailsResponse = {
  cvId: 'cv-1',
  detailsStatus: 'EXTRACTED',
  editedByCandidate: false,
  fullName: 'Kasun Silva',
  email: 'kasun@example.com',
  phone: null,
  location: '  ',
  summary: null,
  experienceYears: 5,
  skills: ['Java', 'Spring Boot'],
  experience: [{ title: 'SWE', company: 'Acme', startDate: '2022', endDate: 'Present', description: null }],
  education: [{ degree: 'BSc', fieldOfStudy: 'CS', institution: 'UoM', graduationYear: 2020 }],
  certifications: [],
  languages: ['English'],
  extractedAt: '2026-12-30T00:00:00Z',
  candidateEditedAt: null,
  version: 2,
};

describe('cvDetails helpers', () => {
  it('formats null, undefined, and blank strings as Not found', () => {
    expect(formatCvValue(null)).toBe(NOT_FOUND_TEXT);
    expect(formatCvValue(undefined)).toBe(NOT_FOUND_TEXT);
    expect(formatCvValue('   ')).toBe(NOT_FOUND_TEXT);
    expect(formatCvValue('Colombo')).toBe('Colombo');
    expect(formatCvValue(5)).toBe('5');
  });

  it('round-trips draft to request with version and trimmed arrays', () => {
    const draft = toCvDetailsDraft(SAMPLE_DETAILS);
    draft.skills = ' Java , , TypeScript ';
    draft.phone = '   ';

    const request = toCvDetailsRequest(draft, 2);

    expect(request.version).toBe(2);
    expect(request.phone).toBeNull();
    expect(request.skills).toEqual(['Java', 'TypeScript']);
    expect(request.experience).toHaveLength(1);
    expect(request.education).toHaveLength(1);
  });

  it('validates email format and experience years range', () => {
    const draft = toCvDetailsDraft(SAMPLE_DETAILS);
    draft.email = 'not-an-email';
    draft.experienceYears = 75;

    expect(validateCvDetailsDraft(draft)).toEqual({
      email: 'Enter a valid email address.',
      experienceYears: 'Experience must be between 0 and 70 years.',
    });

    draft.email = '';
    draft.experienceYears = 5;
    expect(validateCvDetailsDraft(draft)).toEqual({});
  });
});
