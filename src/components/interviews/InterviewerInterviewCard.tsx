import {
  CalendarOutlined,
  ClockCircleOutlined,
  EnvironmentOutlined,
  FormOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import { Button as AntButton } from 'antd';
import type { Ref } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { InterviewerInterview, ScorecardSummary } from '../../api/types';
import { useCan } from '../../auth/useCan';
import { downloadInterviewIcs, formatInterviewWhen } from '../../candidate/interviews';
import { applicantPath } from '../../dashboard/applicants';
import {
  canGiveFeedback,
  interviewFeedbackPath,
  isInProgress,
  joinLink,
  roundOrdinal,
} from '../../dashboard/interviewerInterviews';
import { formatRelativeTime } from '../../utils/format';
import { linkedItemClass } from '../../utils/useLinkedItem';
import { Button } from '../ui/Button';

const TAG = 'rounded-pill px-2 py-0.5 text-caption font-medium';

/** The day it starts on, as a small calendar leaf. The full date is in the text beside it. */
function DateTile({ startAt, muted }: Readonly<{ startAt: string; muted: boolean }>) {
  const date = new Date(startAt);
  return (
    <span
      aria-hidden="true"
      className={`flex size-14 shrink-0 flex-col items-center justify-center rounded-xl ${
        muted ? 'bg-slate-100 text-slate-500' : 'bg-primary-50 text-primary-700'
      }`}
    >
      <span className="text-caption font-semibold uppercase">{date.toLocaleDateString(undefined, { month: 'short' })}</span>
      <span className="text-title leading-none font-bold tabular-nums">{date.getDate()}</span>
    </span>
  );
}

function StatusTag({ interview, now }: Readonly<{ interview: InterviewerInterview; now: number }>) {
  if (interview.status === 'CANCELLED') return <span className={`${TAG} bg-error-bg text-error-text`}>Cancelled</span>;
  if (interview.feedbackSubmitted) return <span className={`${TAG} bg-success-bg text-success-text`}>Feedback sent</span>;
  if (isInProgress(interview, now)) return <span className={`${TAG} bg-primary-50 text-primary-700`}>In progress</span>;
  if (Date.parse(interview.endAt) <= now) {
    return (
      <span className={`${TAG} bg-warning-bg text-warning-text`}>
        Ended {formatRelativeTime(interview.endAt, new Date(now))}
      </span>
    );
  }
  if (interview.status === 'RESCHEDULED') {
    return <span className={`${TAG} bg-highlight-bg text-highlight-text`}>Rescheduled</span>;
  }
  return null;
}

/**
 * One of my interviews: who, for which job and round, when and where, and what
 * I can do about it now. The name is shown exactly as the server sent it, so
 * under blind hiring it stays "Applicant #3" here and in the calendar file.
 */
export function InterviewerInterviewCard({
  interview,
  rounds,
  now,
  search,
  linkedRef,
}: Readonly<{
  interview: InterviewerInterview;
  /** The job's interview rounds, once known. */
  rounds: readonly ScorecardSummary[] | undefined;
  now: number;
  /** The list's own tab and filter, kept when the feedback form opens over it. */
  search: string;
  /** Set on the one a notification points at, which is framed. */
  linkedRef?: Ref<HTMLLIElement>;
}>) {
  const allow = useCan();
  const navigate = useNavigate();
  const name = interview.candidateName;
  const cancelled = interview.status === 'CANCELLED';
  const over = Date.parse(interview.endAt) <= now;
  const attending = !cancelled && !over && !interview.feedbackSubmitted;
  const link = joinLink(interview);
  const feedback = canGiveFeedback(interview, now);
  const ordinal = roundOrdinal(interview, rounds);

  return (
    <li
      ref={linkedRef}
      tabIndex={linkedRef ? -1 : undefined}
      aria-current={linkedRef ? 'true' : undefined}
      className={`flex flex-col gap-4 md:flex-row md:items-center md:justify-between ${
        // Its own padding, so the frame does not sit on the text.
        linkedRef ? `my-3 rounded-lg p-3 first:mt-0 last:mb-0 ${linkedItemClass}` : 'py-4 first:pt-0 last:pb-0'
      }`}
    >
      <div className="flex min-w-0 items-start gap-4">
        <DateTile startAt={interview.startAt} muted={!attending && !feedback} />
        <div className="min-w-0">
          <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
            {allow('jobs.view') ? (
              <Link to={applicantPath(interview.jobId, interview.applicationId)} className="text-lead font-semibold">
                {name}
              </Link>
            ) : (
              <span className="text-lead font-semibold text-slate-900">{name}</span>
            )}
            <StatusTag interview={interview} now={now} />
          </p>
          <p className="m-0 mt-0.5 text-small text-slate-600">
            {interview.jobTitle} · {interview.roundName}
            {ordinal && <span className="text-slate-500"> · {ordinal}</span>}
          </p>
          <p className="m-0 mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-small text-slate-600">
            <span className="inline-flex items-start gap-1.5">
              <ClockCircleOutlined aria-hidden className="mt-0.5 text-slate-400" />
              <time dateTime={interview.startAt} className={cancelled ? 'line-through' : undefined}>
                {formatInterviewWhen(interview.startAt, interview.endAt)}
              </time>
            </span>
            <span className="inline-flex min-w-0 items-start gap-1.5">
              {interview.locationType === 'ONLINE' ? (
                <VideoCameraOutlined aria-hidden className="mt-0.5 text-slate-400" />
              ) : (
                <EnvironmentOutlined aria-hidden className="mt-0.5 text-slate-400" />
              )}
              <span className="min-w-0 break-words">{link ? 'Online' : interview.location}</span>
            </span>
          </p>
        </div>
      </div>

      {(attending || feedback) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 md:justify-end">
          {attending && (
            <Button
              variant="ghost"
              icon={<CalendarOutlined aria-hidden />}
              aria-label={`Add to calendar: interview with ${name}`}
              onClick={() => downloadInterviewIcs(interview)}
            >
              Add to calendar
            </Button>
          )}
          {attending && link && (
            <AntButton
              href={link}
              target="_blank"
              rel="noreferrer"
              icon={<VideoCameraOutlined aria-hidden />}
              aria-label={`Join interview with ${name} (opens in a new tab)`}
            >
              Join
            </AntButton>
          )}
          {feedback && (
            <Button
              variant="primary"
              icon={<FormOutlined aria-hidden />}
              aria-label={`Give feedback on ${name}`}
              onClick={() => navigate(interviewFeedbackPath(interview.id, search))}
            >
              Give feedback
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
