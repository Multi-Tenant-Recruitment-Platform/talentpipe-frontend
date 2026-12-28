import {
  AuditOutlined,
  CommentOutlined,
  SolutionOutlined,
  TeamOutlined,
  TrophyOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { teamApi } from '../../api/team';
import type { Overview } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { useCan } from '../../auth/useCan';
import { Card } from '../../components/dashboard/Card';
import { EmptyState } from '../../components/dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../../components/dashboard/ErrorState';
import { InviteMemberModal, type InviteFormValues } from '../../components/dashboard/InviteMemberModal';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { StatCard } from '../../components/dashboard/StatCard';
import { ActivityList } from '../../components/overview/ActivityList';
import { GetStarted } from '../../components/overview/GetStarted';
import { HiresChart } from '../../components/overview/HiresChart';
import { InterviewList } from '../../components/overview/InterviewList';
import { RecentHires } from '../../components/overview/RecentHires';
import { ReviewList } from '../../components/overview/ReviewList';
import { StageBars } from '../../components/overview/StageBars';
import { TopCandidates } from '../../components/overview/TopCandidates';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { hiresShown, overviewKind } from '../../dashboard/overview';
import { describeTeamError, type TeamErrorPlan } from '../../dashboard/teamErrors';
import { useTeamSummary } from '../../dashboard/TeamSummaryContext';
import { useApplicantVacancies } from '../../dashboard/useApplicantVacancies';
import { useOverview } from '../../dashboard/useOverview';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * The workspace overview: how hiring is going, and what needs the reader now.
 *
 * <p>In that order of urgency: the headline figures, the decisions waiting,
 * where everyone is, how hiring has gone, then what happened lately. Every member gets the same
 * sections; the server narrows them to the jobs that member may see, and the
 * labels say "your" when it did.</p>
 *
 * <p>Everything shown comes from GET /overview and GET /applicants/vacancies.
 * Neither carries interview dates or offers, so nothing here is derived from
 * them.</p>
 */
export function OverviewPage() {
  const { user } = useAuth();
  const allow = useCan();
  const navigate = useNavigate();
  const { members, pendingInvites, refresh: refreshTeam } = useTeamSummary();
  const { state, retry } = useOverview();
  const review = useApplicantVacancies('published');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [inviteError, setInviteError] = useState<TeamErrorPlan | null>(null);

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  async function handleInvite(values: InviteFormValues) {
    setInviteError(null);
    setInviteSubmitting(true);
    try {
      await teamApi.invite({
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        role: values.role,
      });
      // Keeps the pending-invite KPI and the sidebar seat gauge honest without
      // making the user reload.
      await refreshTeam();
      setInviteOpen(false);
      setNotice(`Invitation sent to ${values.email} — they'll join as ${values.role === 'HR_MANAGER' ? 'an HR Manager' : 'an Interviewer'} once they accept.`);
    } catch (err: unknown) {
      // Into the dialog, not the page: a page-level alert renders behind the
      // modal backdrop, so the admin would see nothing at all.
      const plan = describeTeamError(err, 'invite');
      setInviteError(plan);
    } finally {
      setInviteSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user?.firstName ?? 'there'}`}
        subtitle={`Here's what's happening with your hiring — ${today}`}
        meta={
          pendingInvites.length > 0 && (
            <Link to="/dashboard/team" className="text-small text-white underline underline-offset-4">
              {pendingInvites.length === 1
                ? '1 invitation is waiting for a reply'
                : `${pendingInvites.length} invitations are waiting for a reply`}
            </Link>
          )
        }
      >
        {allow('jobs.manage') && (
          <Button
            variant="secondary"
            onClick={() => navigate('/dashboard/jobs/new')}
            icon={<SolutionOutlined aria-hidden className="text-[16px]" />}
          >
            Post a job
          </Button>
        )}
        {/* Without team.invite the API would only answer 403, so the button
            is not offered. */}
        {allow('team.invite') && (
          <Button
            variant="primary"
            onClick={() => setInviteOpen(true)}
            icon={<UserAddOutlined aria-hidden className="text-[16px]" />}
          >
            Invite member
          </Button>
        )}
      </PageHeader>

      {notice && (
        <Alert tone="info" onDismiss={() => setNotice(null)} className="mb-6">
          {notice}
        </Alert>
      )}

      <OverviewBody
        state={state}
        onRetry={retry}
        review={<ReviewList state={review.state} onRetry={review.retry} />}
        getStarted={<GetStarted hasTeam={members.length > 1} onInvite={() => setInviteOpen(true)} />}
      />

      {/* Mounted only while open, so each invite starts from a clean form. */}
      {allow('team.invite') && inviteOpen && (
        <InviteMemberModal
          open
          onClose={() => {
            setInviteOpen(false);
            setInviteError(null);
          }}
          onInvite={(values) => void handleInvite(values)}
          submitting={inviteSubmitting}
          error={inviteError?.message ?? null}
          errorTone={inviteError?.tone ?? 'error'}
          focusField={inviteError?.focus ?? null}
        />
      )}
    </>
  );
}

/** Below the header: the figures, or what stands in for them. */
function OverviewBody({
  state,
  onRetry,
  review,
  getStarted,
}: Readonly<{
  state: ReturnType<typeof useOverview>['state'];
  onRetry: () => void;
  review: ReactNode;
  getStarted: ReactNode;
}>) {
  const allow = useCan();
  if (state.status === 'error') {
    return (
      <Card>
        <ErrorState title="We couldn't load your overview" description={state.message} onRetry={onRetry} />
      </Card>
    );
  }
  const overview = state.status === 'ready' ? state.overview : null;
  const kind = overview ? overviewKind(overview) : 'figures';
  if (kind === 'new-company') {
    return getStarted;
  }
  if (kind === 'no-jobs') {
    return (
      <Card>
        <EmptyState
          icon={SolutionOutlined}
          title="You're not on any job yet"
          description="When someone adds you to a job's hiring team or interview panel, its applicants and progress appear here."
          action={allow('jobs.manage') ? <Link to="/dashboard/jobs/new">Post a job</Link> : undefined}
        />
      </Card>
    );
  }
  return <Figures overview={overview} review={review} />;
}

/** Two cards side by side, equally tall, on a wide screen; stacked in the same order on a narrow one. */
const PAIR = 'grid grid-cols-1 gap-6 lg:grid-cols-2 [&>.ant-card]:h-full [&>.ant-card]:min-w-0';

/** Every section, or its skeleton while `overview` is null. */
function Figures({ overview, review }: Readonly<{ overview: Overview | null; review: ReactNode }>) {
  const allow = useCan();
  // Known before the figures are, so a label never changes under the reader.
  const allJobs = allow('jobs.viewAll');
  const allApplicants = allow('pipeline.view');
  const figure = (value: number | undefined) => (value === undefined ? '—' : value.toLocaleString());
  const drafts = overview?.jobs.drafts ?? 0;
  const applicants = overview?.applicants;

  return (
    <div className="flex flex-col gap-6" aria-busy={overview === null}>
      <section aria-label="Key figures" className="grid grid-cols-2 gap-4 xl:grid-cols-5 max-xl:[&>*:first-child]:col-span-2">
        <StatCard
          label={allJobs ? 'Open jobs' : 'Your open jobs'}
          value={figure(overview?.jobs.open)}
          hint={drafts > 0 ? `${drafts} ${drafts === 1 ? 'draft' : 'drafts'}` : undefined}
          icon={SolutionOutlined}
          to="/dashboard/jobs"
        />
        <StatCard
          label={allApplicants ? 'Active applicants' : 'Your active applicants'}
          value={figure(applicants?.active)}
          icon={TeamOutlined}
          to="/dashboard/applicants"
        />
        <StatCard
          label="Waiting for review"
          value={figure(applicants?.awaitingReview)}
          icon={AuditOutlined}
          to="/dashboard/applicants"
        />
        <StatCard
          label="In interviews"
          value={figure(applicants?.inInterview)}
          icon={CommentOutlined}
          to={allow('pipeline.view') ? '/dashboard/pipeline' : undefined}
        />
        <StatCard label="Hired" value={figure(overview?.hires.last30Days)} hint="last 30 days" icon={TrophyOutlined} />
      </section>

      <div className={PAIR}>
        <Card
          title="Jobs to review"
          subtitle="Open jobs with people waiting for a decision"
          action={
            <Link to="/dashboard/applicants" className="font-semibold">
              All applicants
            </Link>
          }
        >
          {review}
        </Card>
        <Card title="Top candidates" subtitle="Best AI match among people waiting for a decision">
          {overview ? (
            <TopCandidates
              candidates={overview.topCandidates}
              awaitingReview={overview.applicants.awaitingReview}
            />
          ) : (
            <RowsSkeleton rows={4} label="Loading top candidates…" />
          )}
        </Card>
      </div>

      <div className={PAIR}>
        <Card
          title="Applicants by stage"
          subtitle="Where everyone in your open jobs is now"
          action={
            allow('pipeline.view') && (
              <Link to="/dashboard/pipeline" className="font-semibold">
                View pipeline
              </Link>
            )
          }
        >
          {overview ? (
            <StageBars stages={overview.stages} applicants={overview.applicants} />
          ) : (
            <RowsSkeleton rows={4} label="Loading stages…" />
          )}
        </Card>
        <Card title="People in interviews" subtitle="Your own rounds first, then the longest waiting">
          {overview ? (
            <InterviewList interviews={overview.interviews} total={overview.applicants.inInterview} />
          ) : (
            <RowsSkeleton rows={4} label="Loading interviews…" />
          )}
        </Card>
      </div>

      <Hires overview={overview} />

      <Card title="Recent activity" subtitle="The latest on your applicants, closed jobs included">
        {overview ? (
          <ActivityList activity={overview.activity} />
        ) : (
          <RowsSkeleton rows={5} label="Loading activity…" />
        )}
      </Card>
    </div>
  );
}

/** How hiring has gone. One card while nobody has been hired: two empty ones would say the same thing twice. */
function Hires({ overview }: Readonly<{ overview: Overview | null }>) {
  const hires = overview?.hires;
  if (hires && hiresShown(hires) === 0 && hires.recent.length === 0) {
    return (
      <Card title="Hires">
        <EmptyState
          icon={TrophyOutlined}
          title="No hires yet"
          description="When someone reaches the last stage of a job's pipeline they are marked as hired. Your hires per month and average time to hire then appear here."
        />
      </Card>
    );
  }
  return (
    <div className={PAIR}>
      <Card title="Hires per month" subtitle="The last six months, closed jobs included">
        {hires ? <HiresChart hires={hires} /> : <RowsSkeleton rows={4} label="Loading hires…" />}
      </Card>
      <Card title="Recent hires" subtitle="The latest people to join">
        {hires ? <RecentHires hires={hires.recent} /> : <RowsSkeleton rows={4} label="Loading recent hires…" />}
      </Card>
    </div>
  );
}
