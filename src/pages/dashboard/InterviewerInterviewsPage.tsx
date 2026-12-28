import { CalendarOutlined, CheckCircleOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { Drawer, Flex, Grid, Radio, Select } from 'antd';
import { useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import type { InterviewerInterview } from '../../api/types';
import { Card } from '../../components/dashboard/Card';
import { EmptyState } from '../../components/dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../../components/dashboard/ErrorState';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { InterviewerInterviewCard } from '../../components/interviews/InterviewerInterviewCard';
import { InterviewFeedbackModal } from '../../components/interviews/InterviewFeedbackModal';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import {
  countActive,
  feedbackBlocker,
  groupByDay,
  groupInterviewerInterviews,
  jobsOf,
  MY_INTERVIEWS_PATH,
  type InterviewerGroups,
} from '../../dashboard/interviewerInterviews';
import { useInterviewerInterviews, useJobRounds, useNow } from '../../dashboard/useInterviewerInterviews';
import { LINKED_INTERVIEW } from '../../notifications/notifications';
import { useLinkedVisit, useScrollToLinked } from '../../utils/useLinkedItem';

const NONE: InterviewerInterview[] = [];
const LIST = 'm-0 list-none divide-y divide-slate-100 p-0';

/** What the list hands the feedback form it opens. */
interface FeedbackContext {
  /** Null while the list is loading or couldn't be. */
  interviews: InterviewerInterview[] | null;
  now: number;
  onSent: (interview: InterviewerInterview) => void;
}

type RenderCard = (interview: InterviewerInterview) => ReactNode;

function CompletedList({ interviews, card }: Readonly<{ interviews: InterviewerInterview[]; card: RenderCard }>) {
  return (
    <Card title="Completed" subtitle="Interviews you've sent feedback for, latest first">
      {interviews.length > 0 ? (
        <ul className={LIST}>{interviews.map(card)}</ul>
      ) : (
        <EmptyState
          icon={CheckCircleOutlined}
          title="Nothing completed yet"
          description="Interviews move here once you've sent your feedback."
        />
      )}
    </Card>
  );
}

/** Feedback owed, then what is coming up day by day; or that there is nothing left to do. */
function ToDoLists({
  groups,
  now,
  oneJob,
  card,
}: Readonly<{
  groups: InterviewerGroups;
  now: number;
  /** The list is narrowed to one job, so "nothing" is only true of that job. */
  oneJob: boolean;
  card: RenderCard;
}>) {
  const scope = oneJob ? ' for this job' : '';
  if (groups.owed.length === 0 && groups.upcoming.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={CheckCircleOutlined}
          title="You're all caught up"
          description={`You owe no feedback and have no interviews coming up${scope}.`}
        />
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {groups.owed.length > 0 && (
        <Card title={`Feedback you owe (${groups.owed.length})`} subtitle="Finished interviews, longest waiting first">
          <ul className={LIST}>{groups.owed.map(card)}</ul>
        </Card>
      )}
      <Card title={`Upcoming (${countActive(groups.upcoming)})`} subtitle="Times are in your own time zone">
        {groups.upcoming.length > 0 ? (
          <div className="flex flex-col gap-6">
            {groupByDay(groups.upcoming, now).map((day) => (
              <section key={day.label} aria-label={day.label}>
                <h3 className="m-0 mb-3 text-small font-semibold text-slate-500">{day.label}</h3>
                <ul className={LIST}>{day.interviews.map(card)}</ul>
              </section>
            ))}
          </div>
        ) : (
          <p className="m-0 text-slate-600">You have no interviews coming up{scope}.</p>
        )}
      </Card>
    </div>
  );
}

/**
 * The interviewer's own page: the feedback they still owe first, then the
 * interviews coming up, whichever jobs and rounds those are for. An interview
 * leaves "To do" as soon as their feedback is in, and is kept under
 * "Completed".
 *
 * <p>The server returns only interviews the member is on the panel of. The
 * feedback form is a child route over the list, so it can be linked to and Back
 * closes it.</p>
 */
export function InterviewerInterviewsPage() {
  const linked = useLinkedVisit(LINKED_INTERVIEW);
  const { state, retry, markSubmitted } = useInterviewerInterviews(linked.visit);
  const now = useNow();
  const [params, setParams] = useSearchParams();
  const [sentFor, setSentFor] = useState<string | null>(null);

  const all = state.status === 'ready' ? state.interviews : NONE;
  const rounds = useJobRounds(all);
  const jobs = jobsOf(all);
  const jobId = jobs.find((job) => job.id === params.get('job'))?.id;
  const groups = groupInterviewerInterviews(jobId ? all.filter((i) => i.jobId === jobId) : all, now);
  const isLinked = (interview: InterviewerInterview) => interview.id === linked.id;
  // A notification may point at an interview that is done by now, which is on the other tab.
  const completedTab = params.get('tab') === 'completed' || groups.completed.some(isLinked);
  const onScreen = completedTab ? groups.completed : [...groups.owed, ...groups.upcoming];
  const linkedRef = useScrollToLinked(linked.visit, onScreen.some(isLinked));

  // What the feedback form keeps in its address: the tab and the filter, not which interview was linked to.
  const listParams = new URLSearchParams(params);
  listParams.delete(LINKED_INTERVIEW);
  const search = listParams.size > 0 ? `?${listParams}` : '';

  function setParam(name: string, value: string | undefined) {
    const updated = new URLSearchParams(listParams);
    if (value) updated.set(name, value);
    else updated.delete(name);
    setParams(updated, { replace: true });
  }

  const card = (interview: InterviewerInterview) => (
    <InterviewerInterviewCard
      key={interview.id}
      interview={interview}
      rounds={rounds.get(interview.jobId)}
      now={now}
      search={search}
      linkedRef={isLinked(interview) ? linkedRef : undefined}
    />
  );

  let body;
  if (state.status === 'loading') {
    body = (
      <Card>
        <RowsSkeleton rows={4} label="Loading your interviews…" />
      </Card>
    );
  } else if (state.status === 'error') {
    body = (
      <Card>
        <ErrorState title="We couldn't load your interviews" description={state.message} onRetry={retry} />
      </Card>
    );
  } else if (all.length === 0) {
    body = (
      <Card>
        <EmptyState
          icon={CalendarOutlined}
          title="No interviews yet"
          description="When someone books you for an interview, it appears here with its time, place and candidate."
        />
      </Card>
    );
  } else if (completedTab) {
    body = <CompletedList interviews={groups.completed} card={card} />;
  } else {
    body = <ToDoLists groups={groups} now={now} oneJob={!!jobId} card={card} />;
  }

  const context: FeedbackContext = {
    interviews: state.status === 'ready' ? state.interviews : null,
    now,
    onSent: (interview) => {
      setSentFor(interview.candidateName);
      markSubmitted(interview.id);
    },
  };

  return (
    <section>
      <PageHeader title="My interviews" subtitle="The interviews you're on, and the feedback you still owe." />

      {sentFor && (
        <Alert tone="success" onDismiss={() => setSentFor(null)} className="mb-5">
          Your feedback on {sentFor} was sent. You&rsquo;ll find the interview under Completed.
        </Alert>
      )}

      {all.length > 0 && (
        <Flex wrap align="center" justify="space-between" gap={12} className="mb-5">
          <fieldset className="m-0 border-0 p-0">
            <legend className="sr-only">Which interviews</legend>
            <Radio.Group
              value={completedTab ? 'completed' : 'todo'}
              onChange={(e) => setParam('tab', e.target.value === 'completed' ? 'completed' : undefined)}
              optionType="button"
              buttonStyle="solid"
              options={[
                { value: 'todo', label: `To do (${groups.owed.length + countActive(groups.upcoming)})` },
                { value: 'completed', label: `Completed (${groups.completed.length})` },
              ]}
            />
          </fieldset>
          {jobs.length > 1 && (
            <Select
              aria-label="Filter by job"
              className="w-full sm:w-72"
              value={jobId ?? ''}
              onChange={(value) => setParam('job', value || undefined)}
              options={[{ value: '', label: 'All jobs' }, ...jobs.map((job) => ({ value: job.id, label: job.title }))]}
            />
          )}
        </Flex>
      )}

      {body}
      <Outlet context={context} />
    </section>
  );
}

/** One interview's feedback form, opened by its route over the list, or why it can't be filled in. */
export function InterviewFeedbackRoute() {
  const { interviewId = '' } = useParams();
  const { interviews, now, onSent } = useOutletContext<FeedbackContext>();
  const navigate = useNavigate();
  const { search } = useLocation();
  const screens = Grid.useBreakpoint();
  // Sent, and on the way back to the list: without this it would briefly say "already sent".
  const [sent, setSent] = useState(false);

  // The page itself shows the loading and error states.
  if (interviews === null || sent) return null;

  const close = () => navigate(`${MY_INTERVIEWS_PATH}${search}`);
  const interview = interviews.find((item) => item.id === interviewId);
  const blocker = feedbackBlocker(interview, now);

  if (!interview || blocker) {
    return (
      <Drawer
        open
        placement="right"
        size={screens.md ? 520 : '100%'}
        title="Interview feedback"
        closable={{ 'aria-label': 'Close' }}
        onClose={close}
      >
        <EmptyState
          icon={InfoCircleOutlined}
          title={blocker?.title ?? ''}
          description={blocker?.description ?? ''}
          action={<Button onClick={close}>Back to my interviews</Button>}
        />
      </Drawer>
    );
  }

  return (
    <InterviewFeedbackModal
      open
      interview={interview}
      subject={`${interview.candidateName} · ${interview.jobTitle}`}
      onClose={close}
      onSaved={() => {
        setSent(true);
        onSent(interview);
      }}
    />
  );
}
