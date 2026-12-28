import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claimReload, isMissingPageFile } from './staleBuild';

describe('isMissingPageFile', () => {
  it.each([
    'Failed to fetch dynamically imported module: http://localhost/assets/ApplyPage-old.js',
    'error loading dynamically imported module: http://localhost/assets/ApplyPage-old.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/ApplyPage-old.css',
  ])('recognises "%s"', (message) => {
    expect(isMissingPageFile(new TypeError(message))).toBe(true);
  });

  it('leaves other errors alone', () => {
    expect(isMissingPageFile(new Error('Network Error'))).toBe(false);
    expect(isMissingPageFile('Importing a module script failed.')).toBe(false);
  });
});

describe('claimReload', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('allows one reload per build, so the next deploy gets its own', () => {
    expect(claimReload('build-1')).toBe(true);
    expect(claimReload('build-1')).toBe(false);
    expect(claimReload('build-2')).toBe(true);
  });

  it('does not reload when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(claimReload('build-1')).toBe(false);
  });
});
