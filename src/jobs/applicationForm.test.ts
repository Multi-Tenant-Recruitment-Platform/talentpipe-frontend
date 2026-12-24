import { describe, expect, it } from 'vitest';
import {
  INITIAL_APPLICATION,
  canAttachCv,
  formatFileSize,
  toApplicationRequest,
  validateApplication,
  validateResume,
  type ApplicationFormValues,
} from './applicationForm';

function makeFile(name: string, size = 1024) {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

const SAVED = { fileName: 'saved.pdf', sizeBytes: 10, url: null };
const OUTSIDER = { inTalentPool: false, cv: null };
const MEMBER = { inTalentPool: true, cv: null };
const MEMBER_WITH_CV = { inTalentPool: true, cv: SAVED };
const AGREED: ApplicationFormValues = { ...INITIAL_APPLICATION, consent: true };

describe('canAttachCv', () => {
  it('needs membership or the candidate’s own tick', () => {
    expect(canAttachCv(INITIAL_APPLICATION, OUTSIDER)).toBe(false);
    expect(canAttachCv({ ...INITIAL_APPLICATION, includeInTalentPool: true }, OUTSIDER)).toBe(true);
    expect(canAttachCv(INITIAL_APPLICATION, MEMBER)).toBe(true);
  });
});

describe('validateApplication', () => {
  it('starts with nothing agreed to, and requires consent', () => {
    expect(INITIAL_APPLICATION).toEqual({ includeInTalentPool: false, resume: null, consent: false });
    expect(validateApplication(INITIAL_APPLICATION, OUTSIDER)).toEqual({ consent: expect.any(String) });
  });

  it('does not ask for a CV that could not be sent', () => {
    expect(validateApplication(AGREED, OUTSIDER)).toEqual({});
    expect(validateApplication({ ...AGREED, resume: makeFile('cv.png') }, OUTSIDER)).toEqual({});
  });

  it('asks for a CV once one can be added', () => {
    expect(validateApplication({ ...AGREED, includeInTalentPool: true }, OUTSIDER).resume).toBeTruthy();
    expect(validateApplication(AGREED, MEMBER).resume).toBeTruthy();
    expect(validateApplication({ ...AGREED, resume: makeFile('cv.pdf') }, MEMBER)).toEqual({});
  });

  it('does not ask for one when the profile already holds one, but still checks a chosen one', () => {
    expect(validateApplication(AGREED, MEMBER_WITH_CV)).toEqual({});
    expect(validateApplication({ ...AGREED, resume: makeFile('cv.png') }, MEMBER_WITH_CV).resume).toBeTruthy();
  });
});

describe('validateResume', () => {
  it.each(['cv.pdf', 'CV.DOCX'])('accepts %j', (name) => {
    expect(validateResume(makeFile(name))).toBeUndefined();
  });

  it('rejects other file types', () => {
    for (const name of ['cv.png', 'cv.pdf.exe', 'resume.doc']) {
      expect(validateResume(makeFile(name))).toMatch(/PDF or DOCX/);
    }
  });

  it('rejects empty files and files over 5 MB', () => {
    expect(validateResume(makeFile('cv.pdf', 0))).toMatch(/empty/);
    expect(validateResume(makeFile('cv.pdf', 5 * 1024 * 1024))).toBeUndefined();
    expect(validateResume(makeFile('cv.pdf', 5 * 1024 * 1024 + 1))).toMatch(/under 5\.0 MB/);
  });
});

describe('formatFileSize', () => {
  it('shows small files in KB and larger ones in MB', () => {
    expect(formatFileSize(200)).toBe('1 KB');
    expect(formatFileSize(340 * 1024)).toBe('340 KB');
    expect(formatFileSize(1.25 * 1024 * 1024)).toBe('1.3 MB');
  });
});

describe('toApplicationRequest', () => {
  it.each([true, false])('sends the Talent Pool choice as made: %j', (includeInTalentPool) => {
    expect(toApplicationRequest({ ...AGREED, includeInTalentPool })).toEqual({ consentGiven: true, includeInTalentPool });
  });
});
