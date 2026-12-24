import { useCallback, useEffect, useState } from 'react';
import { apiErrorMessage } from '../api/client';
import { scorecardsApi } from '../api/scorecards';
import type { ScorecardSummary } from '../api/types';

interface JobScorecardsController {
  /** The vacancy's interview rounds in pipeline order; null until the first answer. */
  rounds: ScorecardSummary[] | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
  /** After a save: the round reads "Defined" with its new count, without asking the server again. */
  markSaved: (stageId: string, criterionCount: number) => void;
}

/**
 * Whether each interview round of a vacancy has its scorecard, for the job
 * page. Read once per vacancy; a failed read can be retried.
 */
export function useJobScorecards(jobId: string): JobScorecardsController {
  const [result, setResult] = useState<{ jobId: string; rounds: ScorecardSummary[] | null; error: string | null } | null>(
    null,
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    scorecardsApi
      .list(jobId, controller.signal)
      .then((rounds) => setResult({ jobId, rounds, error: null }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setResult({ jobId, rounds: null, error: apiErrorMessage(err, "We couldn't load the interview scorecards.") });
      });
    return () => controller.abort();
  }, [jobId, attempt]);

  // Back to loading while it asks again.
  const retry = useCallback(() => {
    setResult(null);
    setAttempt((value) => value + 1);
  }, []);

  const markSaved = useCallback((stageId: string, criterionCount: number) => {
    setResult((previous) =>
      previous?.rounds
        ? {
            ...previous,
            rounds: previous.rounds.map((round) =>
              round.stageId === stageId ? { ...round, defined: criterionCount > 0, criterionCount } : round,
            ),
          }
        : previous,
    );
  }, []);

  const current = result?.jobId === jobId ? result : null;
  return {
    rounds: current?.rounds ?? null,
    loading: current === null,
    error: current?.error ?? null,
    retry,
    markSaved,
  };
}
