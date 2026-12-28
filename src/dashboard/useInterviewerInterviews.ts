import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiErrorMessage } from '../api/client';
import { interviewsApi } from '../api/interviews';
import { pipelineBoardApi } from '../api/pipelineBoard';
import type { InterviewerInterview, ScorecardSummary } from '../api/types';
import { jobsOf } from './interviewerInterviews';

export type InterviewerInterviewsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; interviews: InterviewerInterview[] };

/**
 * The interviews the signed-in member is on the panel of, whatever their job.
 *
 * @param visit changes when something asks for the latest list, such as a notification that was opened
 */
export function useInterviewerInterviews(visit = '') {
  const [state, setState] = useState<InterviewerInterviewsState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    interviewsApi
      .mineForInterviewer(controller.signal)
      .then((interviews) => {
        if (!controller.signal.aborted) setState({ status: 'ready', interviews });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        // A list already on screen outlives a failed refresh of it.
        setState((current) =>
          current.status === 'ready' ? current : { status: 'error', message: apiErrorMessage(err, 'Try again in a moment.') },
        );
      });
    return () => controller.abort();
  }, [attempt, visit]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  /** My feedback was accepted: the interview is done at once, then the list is read again behind it. */
  const markSubmitted = useCallback((interviewId: string) => {
    setState((current) =>
      current.status === 'ready'
        ? {
            status: 'ready',
            interviews: current.interviews.map((interview) =>
              interview.id === interviewId ? { ...interview, feedbackSubmitted: true } : interview,
            ),
          }
        : current,
    );
    setAttempt((n) => n + 1);
  }, []);

  return { state, retry, markSubmitted };
}

const MINUTE = 60_000;

/** The time, to the minute, so an interview that ends moves to "feedback owed" while the page is open. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * Every interview round of each of these interviews' jobs, by job id. Each job
 * has its own pipeline, so the number of rounds differs from job to job. A job
 * that can't be read is left out: its rounds are then shown by name alone.
 */
export function useJobRounds(interviews: readonly InterviewerInterview[]): ReadonlyMap<string, ScorecardSummary[]> {
  const [rounds, setRounds] = useState<ReadonlyMap<string, ScorecardSummary[]>>(new Map());
  const jobIds = useMemo(() => jobsOf(interviews).map((job) => job.id).sort((a, b) => a.localeCompare(b)).join(','), [interviews]);

  useEffect(() => {
    if (!jobIds) return;
    const controller = new AbortController();
    for (const jobId of jobIds.split(',')) {
      pipelineBoardApi
        .scorecards(jobId, controller.signal)
        .then((answer) => {
          if (!controller.signal.aborted) setRounds((known) => new Map(known).set(jobId, answer));
        })
        .catch(() => undefined);
    }
    return () => controller.abort();
  }, [jobIds]);

  return rounds;
}
