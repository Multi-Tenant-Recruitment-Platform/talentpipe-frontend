import {
  ArrowRightOutlined,
  CalendarOutlined,
  EnvironmentOutlined,
  EyeInvisibleOutlined,
  LeftOutlined,
  MailOutlined,
  PhoneOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { Descriptions, Drawer, Grid, Progress, Skeleton, Steps, Tabs, Typography } from 'antd';
import { useState } from 'react';
import { applicantsApi } from '../../api/applicants';
import { apiErrorMessage } from '../../api/client';
import { apiErrorStatus } from '../../api/errors';
import type { ApplicantReview, ApplicantRow, Interview } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { useCan } from '../../auth/useCan';
import { ScheduleInterviewModal } from '../interviews/ScheduleInterviewModal';
import { InterviewRoundsPanel } from '../interviews/InterviewRoundsPanel';
import {
  awaitsRecruiter,
  isAutomatedDecision,
  pipelineSteps,
  reachedOnboard,
  reviewThresholds,
  scorePlaceholder,
  scoreTone,
  type Tone,
} from '../../dashboard/applicants';
import { useApplicantReview } from '../../dashboard/useApplicantReview';
import { useSendToInterview } from '../../dashboard/useSendToInterview';
import { slate, status as statusColor } from '../../theme/tokens';
import { formatDate } from '../../utils/format';
import { Avatar } from '../dashboard/Avatar';
import { EmptyState } from '../dashboard/EmptyState';
import { ErrorState } from '../dashboard/ErrorState';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ApplicantCvDetailsPanel } from './ApplicantCvDetailsPanel';
import { ApplicantCvPreview } from './ApplicantCvPreview';
import { ApplicantEvaluation } from './ApplicantEvaluation';
import { OverrideDecisionDialog } from './OverrideDecisionDialog';
import { StageHistoryPanel } from './StageHistoryPanel';
import { ReviewStatusTag } from './ApplicantsTable';
import { SendToInterviewDialog } from './SendToInterviewDialog';

const RING: Record<Tone, string> = {
  success: statusColor.success,
  warning: statusColor.warning,
  error: statusColor.error,
  highlight: statusColor.highlightText,
  neutral: slate[400],
};

/**
 * One applicant's application, in a panel over the list: who they are, where
 * they are in the vacancy's pipeline, and — in tabs — how closely their CV
 * matches, the CV itself, and everything that has happened so far.
 *
 * <p>Opened by its own address, so a refresh or a shared link reopens it, and
 * Back closes it. Previous and Next walk the list as it is shown, filters and
 * order included, so a recruiter can review a band without closing the
 * panel.</p>
 */
export function ApplicantReviewDrawer({
  applicationId,
  rows,
  onNavigate,
  onClose,
  onChanged,
  onScorecardRequired,
}: Readonly<{
  applicationId: string;
  /** The list as shown, for Previous and Next. */
  rows: ApplicantRow[];
  onNavigate: (applicationId: string) => void;
  onClose: () => void;
  /** After a decision: the list behind the panel reloads to match. */
  onChanged?: () => void;
  /**
   * "Send to interview" was refused because the round has no scorecard. Without
   * this, the confirmation shows the server's own message.
   */
  onScorecardRequired?: (applicationId: string, stageId: string | undefined) => void;
}>) {
  const { state, retry, replace } = useApplicantReview(applicationId);
  const allow = useCan();
  const { user } = useAuth();
  // The rejection being confirmed; sending to interview has its own flow below.
  const [confirmingReject, setConfirmingReject] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [overriding, setOverriding] = useState(false);
  // Cleared when moving to another applicant, so a notice never sits on the wrong person.
  const [notice, setNotice] = useState<{ for: string; text: string } | null>(null);
  const [interviewVersion, setInterviewVersion] = useState(0);
  const [scheduleTarget, setScheduleTarget] = useState<{
    stageId: string | null;
    interview: Interview | null;
  } | null>(null);
  const send = useSendToInterview({
    onSent: (updated) => {
      replace(updated);
      setNotice({ for: updated.application.id, text: `${updated.candidate.name} was sent to the interview stage.` });
      onChanged?.();
    },
    onStale: (target) => showLatest(target.applicationId),
    onScorecardRequired: onScorecardRequired
      ? (details, target) => onScorecardRequired(target.applicationId, details.stageId)
      : undefined,
  });

  const review = state.status === 'ready' ? state.review : null;
  // Anyone still waiting for a decision can be sent on: advanced applicants are
  // at interview already, and rejected ones stay rejected.
  const canSend = !!review && awaitsRecruiter(review.application.reviewStatus) && allow('pipeline.manage');
  // Someone hired can't be rejected; auto-rejected applicants use Override instead.
  const canReject =
    !!review &&
    !['HIRED', 'AUTO_REJECTED', 'REJECTED', 'WITHDRAWN'].includes(review.application.reviewStatus) &&
    allow('pipeline.manage');
  const canOverride =
    !!review && isAutomatedDecision(review.application.reviewStatus) && allow('pipeline.override');
  const currentStage = review?.stages.find((stage) => stage.id === review.currentStageId) ?? null;
  const canSchedule =
    !!review &&
    allow('interviews.schedule') &&
    currentStage?.type === 'INTERVIEW' &&
    review.application.vacancy.status !== 'ARCHIVED';

  /** Someone else decided first: show what is true now rather than retry blindly. */
  function showLatest(id: string) {
    setNotice({
      for: id,
      text: 'Someone else updated this applicant after you opened it. The latest version is now showing.',
    });
    retry();
    onChanged?.();
  }

  async function reject() {
    if (!review) return;
    const { id, version } = review.application;
    setRejecting(true);
    setRejectError(null);
    try {
      await applicantsApi.reject(id, version);
      setConfirmingReject(false);
      setNotice({ for: id, text: `${review.candidate.name} was rejected. We're letting them know by email.` });
      retry();
      onChanged?.();
    } catch (err: unknown) {
      const status = apiErrorStatus(err);
      if (status === 409) {
        setConfirmingReject(false);
        showLatest(id);
      } else if (status === 403) {
        setRejectError('Your role no longer allows moving applicants. Sign out and back in if you think this is wrong.');
      } else {
        setRejectError(apiErrorMessage(err, "We couldn't save that decision. Try again in a moment."));
      }
    } finally {
      setRejecting(false);
    }
  }
  const screens = Grid.useBreakpoint();
  const index = rows.findIndex((row) => row.applicationId === applicationId);
  const previous = index > 0 ? rows[index - 1] : null;
  const next = index >= 0 && index < rows.length - 1 ? rows[index + 1] : null;

  const title = state.status === 'ready' ? state.review.candidate.name : 'Applicant';

  return (
    <>
    <Drawer
      open
      placement="right"
      size={screens.md ? 760 : '100%'}
      onClose={onClose}
      title={<span className="sr-only">{title}</span>}
      closable={{ 'aria-label': 'Close' }}
      extra={
        <span className="flex items-center gap-2">
          {canSchedule && (
            <Button
              icon={<CalendarOutlined aria-hidden />}
              onClick={() => setScheduleTarget({ stageId: review.currentStageId, interview: null })}
            >
              Schedule interview
            </Button>
          )}
          {canOverride && (
            <Button variant="secondary" onClick={() => setOverriding(true)}>
              Override decision
            </Button>
          )}
          {canReject && (
            <Button
              variant="secondary"
              onClick={() => {
                setRejectError(null);
                setConfirmingReject(true);
              }}
            >
              Reject
            </Button>
          )}
          {canSend && (
            <Button
              variant="primary"
              onClick={() =>
                send.ask({
                  applicationId: review.application.id,
                  version: review.application.version,
                  name: review.candidate.name,
                })
              }
            >
              Send to interview
              <ArrowRightOutlined aria-hidden />
            </Button>
          )}
          <span className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Previous applicant"
            disabled={!previous}
            onClick={() => previous && onNavigate(previous.applicationId)}
          >
            <LeftOutlined aria-hidden />
          </Button>
          {index >= 0 && (
            <span className="text-caption tabular-nums text-slate-500">
              {index + 1} of {rows.length}
            </span>
          )}
          <Button
            variant="ghost"
            size="sm"
            aria-label="Next applicant"
            disabled={!next}
            onClick={() => next && onNavigate(next.applicationId)}
          >
            <RightOutlined aria-hidden />
          </Button>
          </span>
        </span>
      }
    >
      {notice && notice.for === applicationId && (
        <Alert tone="success" className="mb-5">
          {notice.text}
        </Alert>
      )}
      {state.status === 'loading' && (
        <div className="flex flex-col gap-6">
          <Skeleton avatar active paragraph={{ rows: 2 }} />
          <Skeleton active paragraph={{ rows: 6 }} />
          <span className="sr-only">Loading the application…</span>
        </div>
      )}
      {state.status === 'error' &&
        (state.notFound ? (
          <EmptyState
            icon={EyeInvisibleOutlined}
            title="This application isn't available"
            description={state.message}
            action={
              <Button variant="secondary" onClick={onClose}>
                Back to the list
              </Button>
            }
          />
        ) : (
          <ErrorState title="We couldn't load this application" description={state.message} onRetry={retry} />
        ))}
      {state.status === 'ready' && (
        <ReviewBody
          review={state.review}
          currentUserId={user?.id}
          canSchedule={allow('interviews.schedule')}
          canConduct={allow('interviews.conduct')}
          interviewVersion={interviewVersion}
          onSchedule={(stageId, interview) => setScheduleTarget({ stageId, interview: interview ?? null })}
          onInterviewsChanged={() => setInterviewVersion((n) => n + 1)}
        />
      )}

      <SendToInterviewDialog flow={send} />
      {review && (
        <ConfirmDialog
          open={confirmingReject}
          title="Reject this applicant?"
          description={
            <>
              <strong>{review.candidate.name}</strong> will see their application as rejected, and we'll tell them by
              email.
            </>
          }
          confirmLabel="Reject applicant"
          busyLabel="Rejecting…"
          tone="danger"
          busy={rejecting}
          error={rejectError}
          onConfirm={() => void reject()}
          onCancel={() => setConfirmingReject(false)}
        />
      )}
    </Drawer>
    {scheduleTarget && review && (
      <ScheduleInterviewModal
        open
        applicationId={review.application.id}
        jobId={review.application.vacancy.id}
        candidateName={review.candidate.name}
        stages={review.stages}
        defaultStageId={scheduleTarget.stageId}
        interview={scheduleTarget.interview}
        onClose={() => setScheduleTarget(null)}
        onSaved={() => setInterviewVersion((n) => n + 1)}
      />
    )}
    {review && (
      <OverrideDecisionDialog
        open={overriding}
        applicationId={review.application.id}
        candidateName={review.candidate.name}
        currentStatus={review.application.reviewStatus}
        version={review.application.version}
        onSuccess={(updated) => {
          setOverriding(false);
          replace(updated);
          setNotice({ for: updated.application.id, text: 'Decision overridden and recorded in history.' });
          onChanged?.();
        }}
        onStale={() => {
          setOverriding(false);
          showLatest(review.application.id);
        }}
        onCancel={() => setOverriding(false)}
      />
    )}
    </>
  );
}

function ReviewBody({
  review,
  currentUserId,
  canSchedule,
  canConduct,
  interviewVersion,
  onSchedule,
  onInterviewsChanged,
}: Readonly<{
  review: ApplicantReview;
  currentUserId?: string;
  canSchedule: boolean;
  canConduct: boolean;
  interviewVersion: number;
  onSchedule: (stageId: string | null, interview?: Interview | null) => void;
  onInterviewsChanged: () => void;
}>) {
  const { candidate, application, score } = review;
  const steps = pipelineSteps(review);
  const currentStage = review.stages.find((stage) => stage.id === review.currentStageId)?.name;
  // Blind mode ends at Onboard: from there the server sends who they are, and the CV itself.
  const blind = application.vacancy.blindMode && !reachedOnboard(review);
  const overall = score?.overallScore ?? null;

  const contact = [
    { icon: MailOutlined, value: candidate.email, href: candidate.email ? `mailto:${candidate.email}` : undefined },
    { icon: PhoneOutlined, value: candidate.phone, href: candidate.phone ? `tel:${candidate.phone}` : undefined },
    { icon: EnvironmentOutlined, value: candidate.location, href: undefined },
  ].filter((item) => item.value);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start gap-4">
        <Avatar firstName={candidate.name} size="lg" />
        {/* The minimum width makes the score wrap below on a phone instead of squeezing the name. */}
        <div className="min-w-36 flex-1">
          <Typography.Title level={2} className="m-0 text-section text-slate-900">
            {candidate.name}
          </Typography.Title>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <ReviewStatusTag status={application.reviewStatus} />
            <span className="text-caption text-slate-500">Applied {formatDate(application.appliedAt)}</span>
          </div>
          {blind ? (
            <p className="m-0 mt-2 flex items-center gap-1.5 text-small text-slate-500">
              <EyeInvisibleOutlined aria-hidden className="shrink-0" />
              Blind mode is on: who the candidate is stays hidden.
            </p>
          ) : (
            <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-small text-slate-600">
              {contact.map(({ icon: Icon, value, href }) => (
                <li key={value} className="flex min-w-0 items-center gap-1.5">
                  <Icon aria-hidden className="text-slate-400" />
                  {href ? (
                    <a href={href} className="truncate text-slate-600 hover:text-primary-700">
                      {value}
                    </a>
                  ) : (
                    <span className="truncate">{value}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-col items-center gap-1">
          {overall === null ? (
            <span className="flex size-[76px] items-center justify-center rounded-full bg-slate-100 text-center text-caption text-slate-500">
              {scorePlaceholder({
                scoreStatus: score?.status ?? 'PENDING',
                reviewStatus: application.reviewStatus,
              })}
            </span>
          ) : (
            <Progress
              type="circle"
              size={76}
              percent={overall}
              strokeColor={RING[scoreTone(overall, reviewThresholds(review))]}
              format={() => (
                <span className="text-lead font-semibold tabular-nums text-slate-900">{overall}</span>
              )}
              aria-label={`Semantic Match ${overall} out of 100`}
            />
          )}
          <span className="text-caption text-slate-500">Semantic Match</span>
        </div>
      </header>

      <section aria-label="Recruitment stage" className="rounded-xl border border-slate-200 p-4">
        <Steps
          size="small"
          current={steps.current}
          status={steps.status}
          items={steps.titles.map((title) => ({ title }))}
        />
      </section>

      <Tabs
        defaultActiveKey="overview"
        items={[
          {
            key: 'overview',
            label: 'Overview',
            children: (
              <div className="flex flex-col gap-6">
                <Descriptions
                  size="small"
                  column={{ xs: 1, sm: 2 }}
                  items={[
                    { key: 'vacancy', label: 'Vacancy', children: application.vacancy.title },
                    { key: 'applied', label: 'Applied', children: formatDate(application.appliedAt) },
                    { key: 'stage', label: 'Current stage', children: currentStage ?? steps.titles[steps.current] },
                    application.hiredAt
                      ? { key: 'hired', label: 'Hired on', children: formatDate(application.hiredAt) }
                      : {
                          key: 'decided',
                          label: 'Last decision',
                          children: application.decidedAt ? formatDate(application.decidedAt) : 'None yet',
                        },
                  ]}
                />
                <ApplicantEvaluation review={review} />
                <ApplicantCvDetailsPanel details={review.cvDetails} blind={blind} />
              </div>
            ),
          },
          {
            key: 'cv',
            label: 'CV',
            children: (
              <ApplicantCvPreview
                applicationId={application.id}
                candidateName={candidate.name}
                blind={blind}
                cv={review.cv}
              />
            ),
          },
          {
            key: 'interviews',
            label: 'Interviews',
            children: (
              <InterviewRoundsPanel
                applicationId={application.id}
                stages={review.stages}
                currentStageId={review.currentStageId}
                aiScore={overall}
                canSchedule={canSchedule}
                canConduct={canConduct}
                currentUserId={currentUserId}
                refreshKey={interviewVersion}
                onSchedule={onSchedule}
                onChanged={onInterviewsChanged}
              />
            ),
          },
          {
            key: 'history',
            label: `History (${review.history.length})`,
            children: <StageHistoryPanel applicationId={application.id} initialHistory={review.history} />,
          },
        ]}
      />
    </div>
  );
}
