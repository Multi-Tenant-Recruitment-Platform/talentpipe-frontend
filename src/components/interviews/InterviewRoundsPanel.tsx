import {
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  EditOutlined,
  EnvironmentOutlined,
  MessageOutlined,
  PlusOutlined,
  StopOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { apiErrorMessage } from '../../api/client';
import { interviewsApi } from '../../api/interviews';
import type { Interview, InterviewRecommendation, InterviewStatus } from '../../api/types';
import {
  formatInterviewWhen,
  INTERVIEW_STATUS_LABEL,
  locationKindLabel,
} from '../../candidate/interviews';
import { EmptyState } from '../dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../dashboard/ErrorState';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { InterviewFeedbackModal } from './InterviewFeedbackModal';

export interface InterviewRoundStage {
  id: string;
  name: string;
  type: string;
  position: number;
  /** Configured pass mark on the vacancy's round, when the caller has it. */
  benchmark?: number | null;
}

const RECOMMENDATION_LABEL: Record<InterviewRecommendation, string> = {
  STRONG_HIRE: 'Strong hire',
  HIRE: 'Hire',
  NO_HIRE: 'No hire',
  STRONG_NO_HIRE: 'Strong no hire',
};

function statusClass(status: InterviewStatus): string {
  if (status === 'CANCELLED') return 'border-error-bg bg-error-bg text-error-text';
  if (status === 'RESCHEDULED') return 'border-highlight-bg bg-highlight-bg text-highlight-text';
  return 'border-primary-100 bg-primary-50 text-primary-700';
}

function outcomeLabel(interview: Interview): string {
  if (interview.feedbackSummary.outcome === 'PASSED') return 'Passed';
  if (interview.feedbackSummary.outcome === 'BELOW_PASS_MARK') return 'Below pass mark';
  return 'Awaiting feedback';
}

/**
 * All interview rounds of one application, side by side with the AI screening
 * score so the two are never confused. Shows every booked interview with its
 * status, place, panel and feedback result; scheduling controls appear only
 * for someone with `interviews.schedule`, and the feedback form only for a
 * panellist with `interviews.conduct` who has not answered yet.
 */
export function InterviewRoundsPanel({
  applicationId,
  stages,
  currentStageId,
  aiScore,
  canSchedule,
  canConduct,
  currentUserId,
  refreshKey,
  onSchedule,
  onChanged,
}: Readonly<{
  applicationId: string;
  stages: readonly InterviewRoundStage[];
  currentStageId: string | null;
  aiScore: number | null;
  canSchedule: boolean;
  canConduct: boolean;
  currentUserId?: string;
  refreshKey: number;
  onSchedule: (roundStageId: string | null, interview?: Interview | null) => void;
  onChanged?: () => void;
}>) {
  const [interviews, setInterviews] = useState<Interview[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [feedbackFor, setFeedbackFor] = useState<Interview | null>(null);
  const [cancelFor, setCancelFor] = useState<Interview | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const reload = useCallback(() => setReloadKey((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    interviewsApi
      .listForApplication(applicationId, controller.signal)
      .then((answer) => {
        if (!cancelled) {
          setInterviews(answer);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled && !controller.signal.aborted) {
          setError(apiErrorMessage(err, "We couldn't load this candidate's interviews."));
        }
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [applicationId, refreshKey, reloadKey, attempt]);

  const rounds = [...stages]
    .filter((stage) => stage.type === 'INTERVIEW')
    .sort((a, b) => a.position - b.position);
  const currentType = stages.find((stage) => stage.id === currentStageId)?.type ?? null;
  const canScheduleHere = canSchedule && currentType === 'INTERVIEW';

  async function confirmCancel() {
    if (!cancelFor) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await interviewsApi.cancel(cancelFor.id);
      setCancelFor(null);
      reload();
      onChanged?.();
    } catch (err: unknown) {
      setCancelError(apiErrorMessage(err, "We couldn't cancel this interview. Try again."));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <section aria-labelledby="interview-rounds-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 id="interview-rounds-heading" className="m-0 text-lead font-semibold text-slate-900">
            Interview rounds
          </h4>
          <p className="m-0 mt-1 text-small text-slate-600">
            The AI score and each round's interview score are shown separately and never combined.
          </p>
        </div>
        {canScheduleHere && (
          <Button
            variant="primary"
            size="sm"
            icon={<PlusOutlined aria-hidden />}
            onClick={() => onSchedule(currentStageId, null)}
          >
            Schedule interview
          </Button>
        )}
      </div>

      {error && (
        <ErrorState title="We couldn't load interviews" description={error} onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {!error && interviews === null && (
        <div className="rounded-xl border border-slate-200 p-4">
          <RowsSkeleton rows={2} label="Loading interviews…" />
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <article aria-label="AI screening score" className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-canvas p-4">
          <h5 className="m-0 text-small font-semibold text-slate-700">AI screening score</h5>
          <p className="m-0 text-heading font-bold tabular-nums text-slate-900">
            {aiScore === null ? '—' : `${aiScore} / 100`}
          </p>
          <p className="m-0 text-caption text-slate-500">
            From the CV and job description only. Separate from every interview score.
          </p>
        </article>

        {rounds.map((round) => {
          const roundInterviews = (interviews ?? []).filter((interview) => interview.stageId === round.id);
          const first = roundInterviews[0];
          const passMark = first?.passMark ?? round.benchmark ?? null;
          return (
            <article
              key={round.id}
              aria-label={`${round.name} round`}
              className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-surface p-4"
            >
              <header className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h5 className="m-0 text-small font-semibold text-slate-900">{round.name}</h5>
                  {passMark !== null && (
                    <p className="m-0 text-caption text-slate-500">Pass mark {passMark} / 100</p>
                  )}
                </div>
                {first && (
                  <span className={`rounded-pill border px-2 py-0.5 text-caption font-semibold ${statusClass(first.status)}`}>
                    {INTERVIEW_STATUS_LABEL[first.status]}
                  </span>
                )}
              </header>

              {interviews !== null && roundInterviews.length === 0 && (
                <div className="flex flex-col gap-2">
                  <p className="m-0 text-small text-slate-500">No interview scheduled yet.</p>
                  {canScheduleHere && (
                    <div>
                      <Button size="sm" icon={<CalendarOutlined aria-hidden />} onClick={() => onSchedule(round.id, null)}>
                        Schedule interview
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {roundInterviews.map((interview) => {
                const isPanellist = !!currentUserId && interview.panel.some((member) => member.id === currentUserId);
                const canGiveFeedback =
                  canConduct &&
                  isPanellist &&
                  interview.status !== 'CANCELLED' &&
                  !interview.myFeedbackSubmitted &&
                  !interview.feedbackSummary.complete;
                const summary = interview.feedbackSummary;
                return (
                  <div
                    key={interview.id}
                    data-testid={`interview-${interview.id}`}
                    className="flex flex-col gap-2 rounded-lg bg-canvas p-3 text-small"
                  >
                    <p className="m-0 flex items-start gap-1.5 font-medium text-slate-800">
                      <ClockCircleOutlined aria-hidden className="mt-0.5 text-slate-400" />
                      <span>{formatInterviewWhen(interview.startAt, interview.endAt)}</span>
                    </p>
                    <p className="m-0 flex items-start gap-1.5 break-words text-slate-600">
                      {interview.locationType === 'ONLINE' ? (
                        <MessageOutlined aria-hidden className="mt-0.5 text-slate-400" />
                      ) : (
                        <EnvironmentOutlined aria-hidden className="mt-0.5 text-slate-400" />
                      )}
                      <span>
                        {interview.location}{' '}
                        <span className="text-caption text-slate-500">({locationKindLabel(interview.locationType)})</span>
                      </span>
                    </p>
                    <p className="m-0 flex items-start gap-1.5 text-slate-600">
                      <TeamOutlined aria-hidden className="mt-0.5 text-slate-400" />
                      <span>{interview.panel.map((member) => `${member.firstName} ${member.lastName}`.trim() || member.email).join(', ') || 'No panel recorded'}</span>
                    </p>

                    <div className="rounded-md bg-surface px-2.5 py-2">
                      <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-slate-600">
                        <span className="font-semibold text-slate-800">Interview score:</span>
                        {summary.complete && summary.averageScore !== null ? (
                          <>
                            <span className="font-semibold tabular-nums text-slate-900">{summary.averageScore} / 100</span>
                            <span
                              className={`rounded-pill px-1.5 py-px font-semibold ${
                                summary.outcome === 'PASSED'
                                  ? 'bg-success-bg text-success-text'
                                  : 'bg-error-bg text-error-text'
                              }`}
                            >
                              {outcomeLabel(interview)}
                            </span>
                          </>
                        ) : (
                          <span>
                            Feedback {summary.submittedCount} of {summary.panelCount}
                          </span>
                        )}
                      </p>
                      {summary.passMark !== null && (
                        <p className="m-0 mt-0.5 text-caption text-slate-500">Pass mark {summary.passMark} / 100</p>
                      )}
                    </div>

                    {interview.feedback.length > 0 && (
                      <div className="rounded-md border border-slate-200 bg-surface p-2.5 text-caption text-slate-600">
                        <p className="m-0 font-semibold text-slate-700">
                          Panel feedback ({interview.feedback.length})
                        </p>
                        <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
                          {interview.feedback.map((row) => (
                            <li key={row.id} className="rounded-md border border-slate-200 p-2">
                              <p className="m-0 font-semibold text-slate-800">
                                {row.interviewerName ?? 'Interviewer'} · {RECOMMENDATION_LABEL[row.recommendation]}
                                {row.averageScore !== null ? ` · ${row.averageScore} / 100` : ''}
                              </p>
                              {row.notes && <p className="m-0 mt-0.5 whitespace-pre-line">{row.notes}</p>}
                              <p className="m-0 mt-0.5 text-slate-500">
                                {row.scores.map((score) => `${score.criterionName} ${score.score}/10`).join(' · ')}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {interview.myFeedbackSubmitted && (
                      <p className="m-0 inline-flex items-center gap-1.5 text-caption font-medium text-success-text">
                        <CheckCircleOutlined aria-hidden />
                        Your feedback is submitted
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {canGiveFeedback && (
                        <Button
                          size="sm"
                          variant="primary"
                          icon={<MessageOutlined aria-hidden />}
                          onClick={() => setFeedbackFor(interview)}
                        >
                          Give feedback
                        </Button>
                      )}
                      {canSchedule && interview.status !== 'CANCELLED' && (
                        <>
                          <Button
                            size="sm"
                            icon={<EditOutlined aria-hidden />}
                            onClick={() => onSchedule(round.id, interview)}
                          >
                            Reschedule
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            icon={<StopOutlined aria-hidden />}
                            onClick={() => {
                              setCancelError(null);
                              setCancelFor(interview);
                            }}
                          >
                            Cancel
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </article>
          );
        })}
      </div>

      {rounds.length === 0 && interviews !== null && (
        <EmptyState
          icon={CalendarOutlined}
          title="No interview rounds on this vacancy"
          description="Interviews can be scheduled once the vacancy's pipeline has an interview round."
        />
      )}

      {feedbackFor && (
        <InterviewFeedbackModal
          key={feedbackFor.id}
          open
          interview={feedbackFor}
          onClose={() => setFeedbackFor(null)}
          onSaved={() => {
            reload();
            onChanged?.();
          }}
        />
      )}

      <ConfirmDialog
        open={cancelFor !== null}
        title="Cancel this interview?"
        description="The candidate and panel will see it as cancelled. You can schedule a new interview afterwards."
        confirmLabel="Cancel interview"
        busyLabel="Cancelling…"
        cancelLabel="Keep interview"
        tone="danger"
        busy={cancelling}
        error={cancelError}
        fallbackFocusId="interview-rounds-heading"
        onConfirm={() => void confirmCancel()}
        onCancel={() => {
          if (!cancelling) {
            setCancelFor(null);
            setCancelError(null);
          }
        }}
      />
    </section>
  );
}
