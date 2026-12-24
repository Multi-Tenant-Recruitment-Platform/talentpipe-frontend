import { act, cleanup, renderHook } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const applicants = vi.hoisted(() => ({ advanceToInterview: vi.fn() }));
vi.mock('../api/applicants', () => ({ applicantsApi: applicants }));
const { useSendToInterview } = await import('./useSendToInterview');
const { SCORECARD_REQUIRED_MESSAGE } = await import('./scorecards');

const TARGET = { applicationId: 'a-1', version: 3, name: 'Ashan Gunasekara' };

function refused(data: object) {
  return new AxiosError('refused', '422', undefined, undefined, { status: 422, data } as AxiosResponse);
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('sending to an interview round without a scorecard', () => {
  it('hands the round and the message to a screen that can offer to define it', async () => {
    const onScorecardRequired = vi.fn();
    applicants.advanceToInterview.mockRejectedValue(
      refused({ code: 'SCORECARD_REQUIRED', message: SCORECARD_REQUIRED_MESSAGE, details: { stageId: 's-2' } }),
    );
    const { result } = renderHook(() => useSendToInterview({ onSent: vi.fn(), onStale: vi.fn(), onScorecardRequired }));

    act(() => result.current.ask(TARGET));
    await act(() => result.current.confirm());

    expect(onScorecardRequired).toHaveBeenCalledWith({ stageId: 's-2' }, TARGET, SCORECARD_REQUIRED_MESSAGE);
    expect(result.current.target).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('otherwise keeps the dialog open with the agreed words, even when the server sends none', async () => {
    applicants.advanceToInterview.mockRejectedValue(refused({ code: 'SCORECARD_REQUIRED' }));
    const { result } = renderHook(() => useSendToInterview({ onSent: vi.fn(), onStale: vi.fn() }));

    act(() => result.current.ask(TARGET));
    await act(() => result.current.confirm());

    expect(result.current.error).toBe(SCORECARD_REQUIRED_MESSAGE);
    expect(result.current.target).toEqual(TARGET);
  });
});
