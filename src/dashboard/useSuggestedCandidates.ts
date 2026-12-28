import { useCallback, useEffect, useState } from 'react';
import { apiErrorMessage } from '../api/client';
import { matchingApi } from '../api/matching';
import type { CvJobMatch } from '../api/types';
import { talentPoolSuggestions } from './suggestedCandidates';

export type SuggestedCandidatesState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; suggestions: CvJobMatch[] };

/** The talent-pool CVs closest to a published vacancy. Re-read when the vacancy is saved. */
export function useSuggestedCandidates(jobId: string, vacancyVersion: number) {
  const [state, setState] = useState<SuggestedCandidatesState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    matchingApi
      .rankCvs(jobId, undefined, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', suggestions: talentPoolSuggestions(list.matches) });
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: 'error', message: apiErrorMessage(err, 'Try again in a moment.') });
      });
    return () => controller.abort();
  }, [jobId, vacancyVersion, attempt]);

  const refresh = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  return { state, refresh };
}
