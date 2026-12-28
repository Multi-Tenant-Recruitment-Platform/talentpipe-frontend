import { useCallback, useEffect, useState } from 'react';
import { apiErrorMessage } from '../api/client';
import { overviewApi } from '../api/overview';
import type { Overview } from '../api/types';

export type OverviewState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; overview: Overview };

/** The Overview page's figures, read once when the page opens and again on retry. */
export function useOverview() {
  const [state, setState] = useState<OverviewState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    overviewApi
      .get(controller.signal)
      .then((overview) => {
        if (!controller.signal.aborted) setState({ status: 'ready', overview });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: 'error', message: apiErrorMessage(err, 'Try again in a moment.') });
      });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  return { state, retry };
}
