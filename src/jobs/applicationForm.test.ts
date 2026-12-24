import { describe, expect, it } from 'vitest';
import { formatFileSize, validateApplication, validateResume, type ApplicationFormValues } from './applicationForm';

function makeFile(name: string, size = 1024) {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

const VALID: ApplicationFormValues = { phone: '', resume: makeFile('ada-cv.pdf'), consent: true };

describe('validateApplication', () => {
  it('accepts a complete application', () => {
    expect(validateApplication(VALID, false)).toEqual({});
  });

  it('requires a resume and consent', () => {
    expect(Object.keys(validateApplication({ phone: '', resume: null, consent: false }, false))).toEqual(['resume', 'consent']);
  });

  it('requires a valid phone number only when the profile has none', () => {
    expect(validateApplication(VALID, true).phone).toBe('Enter your phone number.');
    expect(validateApplication({ ...VALID, phone: '123' }, true).phone).toMatch(/valid phone number/);
    expect(validateApplication({ ...VALID, phone: '+94 77 123 4567' }, true)).toEqual({});
  });
});

describe('validateResume', () => {
  it.each(['cv.pdf', 'CV.DOCX', 'resume.doc'])('accepts %j', (name) => {
    expect(validateResume(makeFile(name))).toBeUndefined();
  });

  it('rejects other file types', () => {
    expect(validateResume(makeFile('cv.png'))).toMatch(/PDF, DOC or DOCX/);
    expect(validateResume(makeFile('cv.pdf.exe'))).toMatch(/PDF, DOC or DOCX/);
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
