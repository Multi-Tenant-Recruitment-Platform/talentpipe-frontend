import {
  ArrowRightOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  EnvironmentOutlined,
  LinkOutlined,
  SearchOutlined,
  SolutionOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { useCallback, useEffect, useState, type Ref, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiErrorMessage } from '../api/client';
import { interviewsApi } from '../api/interviews';
import type { CandidateInterview } from '../api/types';
import {
  downloadInterviewIcs,
  formatInterviewWhen,
  groupCandidateInterviews,
  INTERVIEW_STATUS_LABEL,
  locationKindLabel,
} from '../candidate/interviews';
import { EmptyState } from '../components/dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../components/dashboard/ErrorState';
import { HeroBackdrop, heroSurface } from '../components/jobs/HeroBand';
import { Button } from '../components/ui/Button';
import { LINKED_INTERVIEW } from '../notifications/notifications';
import { linkedItemClass, useLinkedVisit, useScrollToLinked } from '../utils/useLinkedItem';

type InterviewsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; interviews: CandidateInterview[] };

const panel = 'overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-xs';

function statusTone(status: CandidateInterview['status']): string {
  switch (status) {
    case 'CANCELLED':
      return 'border-error-bg bg-error-bg text-error-text';
    case 'RESCHEDULED':
      return 'border-highlight-bg bg-highlight-bg text-highlight-text';
    default:
      return 'border-primary-100 bg-primary-50 text-primary-700';
  }
}

/** The interview a notification points at, which is framed and brought into view. */
interface LinkedInterview {
  id: string | null;
  ref: RefObject<HTMLLIElement>;
}

function InterviewCard({
  interview,
  linkedRef,
}: Readonly<{ interview: CandidateInterview; linkedRef?: Ref<HTMLLIElement> }>) {
  const cancelled = interview.status === 'CANCELLED';
  const LocationIcon = interview.locationType === 'ONLINE' ? LinkOutlined : EnvironmentOutlined;
  const onlineLink = interview.locationType === 'ONLINE' && /^https?:\/\//i.test(interview.location);
  return (
    <li
      ref={linkedRef}
      tabIndex={linkedRef ? -1 : undefined}
      aria-current={linkedRef ? 'true' : undefined}
      data-testid="interview-card"
      className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-xs ${cancelled ? 'opacity-75' : ''} ${linkedRef ? linkedItemClass : ''}`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 w-1 ${
          interview.status === 'CANCELLED' ? 'bg-error' : interview.status === 'RESCHEDULED' ? 'bg-highlight-text' : 'bg-primary-600'
        }`}
      />
      <div className="flex flex-col gap-4 p-5 sm:p-6 sm:pl-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="m-0 text-caption font-semibold uppercase tracking-caps text-slate-500">
              {interview.roundName}
            </p>
            <h2 className="m-0 mt-1 text-lead font-semibold text-slate-900">
              {interview.jobTitle ?? 'Job interview'}
            </h2>
          </div>
          <span className={`rounded-pill border px-2.5 py-0.5 text-caption font-semibold ${statusTone(interview.status)}`}>
            {INTERVIEW_STATUS_LABEL[interview.status]}
          </span>
        </div>

        <dl className="m-0 grid gap-3 text-small sm:grid-cols-2">
          <div className="flex items-start gap-2">
            <dt className="m-0 text-slate-500">
              <ClockCircleOutlined aria-hidden className="mt-0.5 text-[15px]" />
              <span className="sr-only">When</span>
            </dt>
            <dd className="m-0 text-slate-800">
              <time dateTime={interview.startAt}>{formatInterviewWhen(interview.startAt, interview.endAt)}</time>
              <span className="mt-0.5 block text-caption text-slate-500">
                {interview.durationMinutes} minutes · scheduled in {interview.timeZone}
              </span>
            </dd>
          </div>
          <div className="flex items-start gap-2">
            <dt className="m-0 text-slate-500">
              <LocationIcon aria-hidden className="mt-0.5 text-[15px]" />
              <span className="sr-only">{locationKindLabel(interview.locationType)}</span>
            </dt>
            <dd className="m-0 min-w-0 break-words text-slate-800">
              {onlineLink ? (
                <a href={interview.location} target="_blank" rel="noreferrer" className="text-primary-700 hover:underline">
                  {interview.location}
                </a>
              ) : (
                interview.location
              )}
              <span className="mt-0.5 block text-caption text-slate-500">
                {locationKindLabel(interview.locationType)}
              </span>
            </dd>
          </div>
        </dl>

        {interview.panel.length > 0 && (
          <p className="m-0 flex items-start gap-2 text-small text-slate-600">
            <TeamOutlined aria-hidden className="mt-0.5 text-[15px] text-slate-400" />
            <span>
              <span className="font-medium text-slate-700">Panel:</span>{' '}
              {interview.panel.map((member) => member.name).join(', ')}
            </span>
          </p>
        )}

        {cancelled ? (
          <p className="m-0 rounded-xl bg-error-bg px-3.5 py-2.5 text-small font-medium text-error-text">
            This interview was cancelled. Check your email or contact the company if you have questions.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={<CalendarOutlined aria-hidden />} onClick={() => downloadInterviewIcs(interview)}>
              Add to calendar
            </Button>
            {interview.status === 'RESCHEDULED' && (
              <span className="text-caption text-slate-500">
                Rescheduled{interview.updatedAt ? ` (updated ${new Date(interview.updatedAt).toLocaleDateString()})` : ''}
              </span>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function InterviewSection({
  title,
  items,
  emptyText,
  linked,
}: Readonly<{ title: string; items: CandidateInterview[]; emptyText?: string; linked: LinkedInterview }>) {
  if (items.length === 0 && !emptyText) {
    return null;
  }
  return (
    <section aria-labelledby={`interviews-${title.toLowerCase().replace(/\s+/g, '-')}`} className="flex flex-col gap-3">
      <h2 id={`interviews-${title.toLowerCase().replace(/\s+/g, '-')}`} className="m-0 text-title font-semibold text-slate-900">
        {title} ({items.length})
      </h2>
      {items.length === 0 ? (
        <p className="m-0 text-small text-slate-500">{emptyText}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {items.map((interview) => (
            <InterviewCard
              key={interview.id}
              interview={interview}
              linkedRef={interview.id === linked.id ? linked.ref : undefined}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export function MyInterviewsPage() {
  const navigate = useNavigate();
  const { id: linkedId, visit } = useLinkedVisit(LINKED_INTERVIEW);
  const [state, setState] = useState<InterviewsState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setState((current) => (current.status === 'ready' ? current : { status: 'loading' }));
    interviewsApi
      .mineForCandidate(controller.signal)
      .then((interviews) => {
        if (!cancelled) {
          setState({ status: 'ready', interviews });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled && !controller.signal.aborted) {
          // A list already on screen outlives a failed refresh of it.
          setState((current) =>
            current.status === 'ready'
              ? current
              : {
                  status: 'error',
                  message: apiErrorMessage(err, 'We could not load your interviews. Check your connection and try again.'),
                },
          );
        }
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
    // Read again when a notification is opened: the interview may be newer than the list on screen.
  }, [attempt, visit]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const groups = state.status === 'ready' ? groupCandidateInterviews(state.interviews) : null;
  const total = groups ? groups.upcoming.length + groups.past.length : 0;
  const found = state.status === 'ready' && state.interviews.some((interview) => interview.id === linkedId);
  const linked: LinkedInterview = { id: linkedId, ref: useScrollToLinked(visit, found) };

  let body;
  if (state.status === 'loading') {
    body = (
      <div className={`${panel} px-5 sm:px-6`}>
        <RowsSkeleton rows={3} label="Loading your interviews…" />
      </div>
    );
  } else if (state.status === 'error') {
    body = (
      <div className={panel}>
        <ErrorState title="Couldn't load your interviews" description={state.message} onRetry={retry} />
      </div>
    );
  } else if (total === 0) {
    body = (
      <div className={panel}>
        <EmptyState
          icon={CalendarOutlined}
          title="No interviews yet"
          description="When a company invites you to an interview, it will appear here with its date, time and joining details."
          action={
            <Button variant="primary" icon={<SearchOutlined aria-hidden />} onClick={() => navigate('/')}>
              Browse jobs
            </Button>
          }
        />
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-8">
        <InterviewSection
          title="Upcoming interviews"
          items={groups?.upcoming ?? []}
          emptyText="You have no upcoming interviews."
          linked={linked}
        />
        <InterviewSection title="Past interviews" items={groups?.past ?? []} linked={linked} />
        {total > 0 && (
          <p className="m-0 flex items-center gap-1.5 text-caption text-slate-500">
            <SolutionOutlined aria-hidden />
            Interview scores and interviewer notes are private and never shown here.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="tp-profile-page">
      <header className={`${heroSurface} rounded-2xl px-6 py-8 shadow-lg sm:px-10 sm:py-10`}>
        <HeroBackdrop />
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="m-0 text-caption font-semibold tracking-caps text-primary-200 uppercase">Your schedule</p>
            <h1 className="m-0 mt-2 text-heading font-bold tracking-heading text-white">My interviews</h1>
            <p className="m-0 mt-2 max-w-xl text-body text-slate-300">
              Every interview booked with you, in your own time zone. Add one to your calendar in a click.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={<ArrowRightOutlined aria-hidden />} onClick={() => navigate('/applications')}>
              Applied jobs
            </Button>
            <Button variant="primary" icon={<SearchOutlined aria-hidden />} onClick={() => navigate('/')}>
              Find more jobs
            </Button>
          </div>
        </div>
      </header>

      {body}
    </div>
  );
}
