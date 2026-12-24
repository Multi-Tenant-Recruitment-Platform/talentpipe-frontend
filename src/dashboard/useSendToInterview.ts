import axios from 'axios';
import { useState } from 'react';
import { applicantsApi } from '../api/applicants';
import { apiErrorMessage } from '../api/client';
import { apiErrorCode, apiErrorDetails } from '../api/errors';
import type { ApplicantReview, ScorecardRequiredDetails } from '../api/types';
import { SCORECARD_REQUIRED_MESSAGE } from './scorecards';

/** Who is being sent on, as the confirmation names them. */
export interface SendTarget {
  applicationId: string;
  /** Sent with the decision, so a stale screen can't overwrite a newer one. */
  version: number;
  name: string;
}

/**
 * The "Send to interview" decision for a manual-review applicant — the one
 * flow behind the button in the applicant panel, the pipeline's stage list and
 * its cards on a phone, so all of them ask the same question and read the
 * server's answer the same way.
 *
 * <p>{@link ask} opens the confirmation; {@link confirm} calls the server. A
 * 409 means someone else decided first: the dialog closes and `onStale` shows
 * what is true now rather than retrying blindly. A refusal because the first
 * interview round has no scorecard goes to `onScorecardRequired` when the
 * caller can offer to define one, and otherwise stays in the dialog in the
 * agreed words; any other failure stays in the dialog for another try.</p>
 */
export function useSendToInterview(handlers: {
  onSent: (review: ApplicantReview, target: SendTarget) => void;
  onStale: (target: SendTarget) => void;
  onScorecardRequired?: (details: Partial<ScorecardRequiredDetails>, target: SendTarget, message: string) => void;
}) {
  const [target, setTarget] = useState<SendTarget | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function ask(next: SendTarget) {
    setError(null);
    setTarget(next);
  }

  function cancel() {
    setTarget(null);
  }

  async function confirm() {
    if (!target) return;
    setSending(true);
    setError(null);
    try {
      const updated = await applicantsApi.advanceToInterview(target.applicationId, target.version);
      setTarget(null);
      handlers.onSent(updated, target);
    } catch (err: unknown) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 409) {
        setTarget(null);
        handlers.onStale(target);
      } else if (apiErrorCode(err) === 'SCORECARD_REQUIRED') {
        const message = apiErrorMessage(err, SCORECARD_REQUIRED_MESSAGE);
        if (handlers.onScorecardRequired) {
          setTarget(null);
          handlers.onScorecardRequired(apiErrorDetails<Partial<ScorecardRequiredDetails>>(err) ?? {}, target, message);
        } else {
          setError(message);
        }
      } else if (status === 403) {
        setError('Your role no longer allows moving applicants. Sign out and back in if you think this is wrong.');
      } else {
        setError(apiErrorMessage(err, "We couldn't send this applicant to interview. Try again in a moment."));
      }
    } finally {
      setSending(false);
    }
  }

  return { target, sending, error, ask, cancel, confirm };
}
