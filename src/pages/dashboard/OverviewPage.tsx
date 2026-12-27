import {
  AuditOutlined,
  CheckCircleOutlined,
  MailOutlined,
  SolutionOutlined,
  TeamOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { Col, Row, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { applicantsApi } from '../../api/applicants';
import { jobsApi } from '../../api/jobs';
import { teamApi } from '../../api/team';
import type { ApplicantVacancy } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { useCan } from '../../auth/useCan';
import { Card } from '../../components/dashboard/Card';
import { EmptyState } from '../../components/dashboard/EmptyState';
import { RowsSkeleton } from '../../components/dashboard/ErrorState';
import { InviteMemberModal, type InviteFormValues } from '../../components/dashboard/InviteMemberModal';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { StatCard } from '../../components/dashboard/StatCard';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { needReview } from '../../dashboard/applicants';
import { describeTeamError, type TeamErrorPlan } from '../../dashboard/teamErrors';
import { useTeamSummary } from '../../dashboard/TeamSummaryContext';

/** How many vacancies the review card lists before pointing at the full page. */
const REVIEW_ROWS = 5;

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * The workspace overview: live roles, their applicants, and the ones waiting
 * for a person to decide.
 *
 * <p>Every member lands here, so each section shows only to a member whose
 * role reaches what it is about. A member who works on a few vacancies gets
 * their own vacancy count and a pointer to them, not the whole company's
 * hiring. Everything shown comes from the API: interviews, hires and activity
 * have no endpoint yet, so they are not here.</p>
 */
export function OverviewPage() {
  const { user } = useAuth();
  const allow = useCan();
  const navigate = useNavigate();
  const { pendingInvites, loading: teamLoading, refresh: refreshTeam } = useTeamSummary();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [inviteError, setInviteError] = useState<TeamErrorPlan | null>(null);
  const [activeJobs, setActiveJobs] = useState<number | null>(null);
  // GET /jobs/counts counts the vacancies the member works on, or every one
  // with jobs.view.all, so it is safe for anyone who may list vacancies.
  const canSeeJobs = allow('jobs.view');
  const seesAllJobs = allow('jobs.viewAll');
  const canSeePipeline = allow('pipeline.view');
  const canSeeTeam = allow('team.view');
  const [vacancies, setVacancies] = useState<ApplicantVacancy[] | 'failed' | null>(null);
  const kpis = [canSeeJobs, canSeePipeline, canSeePipeline, canSeeTeam].filter(Boolean).length;
  const kpiXs = kpis > 1 ? 12 : 24;
  const kpiXl = kpis > 0 ? 24 / kpis : 24;

  useEffect(() => {
    if (!canSeeJobs) {
      return;
    }
    let live = true;
    jobsApi
      .counts()
      .then((counts) => live && setActiveJobs(counts.PUBLISHED ?? 0))
      // A failed count leaves the tile at "—"; the rest of the overview still works.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [canSeeJobs]);

  useEffect(() => {
    if (!canSeePipeline) {
      return undefined;
    }
    const controller = new AbortController();
    applicantsApi
      .vacancies('published', controller.signal)
      .then(setVacancies)
      .catch(() => {
        if (!controller.signal.aborted) setVacancies('failed');
      });
    return () => controller.abort();
  }, [canSeePipeline]);

  const total = (pick: (vacancy: ApplicantVacancy) => number) =>
    Array.isArray(vacancies) ? vacancies.reduce((sum, vacancy) => sum + pick(vacancy), 0).toLocaleString() : '—';

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  async function handleInvite(values: InviteFormValues) {
    setError(null);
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

      {error && (
        <Alert tone="error" className="mb-6">
          {error}
        </Alert>
      )}

      {/* KPI row: one tile per thing the member's role can see. */}
      <Row gutter={[20, 20]}>
        {/* Published vacancies, from GET /jobs/counts. No trend delta: the API
            keeps no history to compare against. */}
        {canSeeJobs && (
          <Col xs={kpiXs} xl={kpiXl}>
            <StatCard
              label={seesAllJobs ? 'Active jobs' : 'Your active jobs'}
              value={activeJobs === null ? '—' : String(activeJobs)}
              icon={SolutionOutlined}
            />
          </Col>
        )}
        {canSeePipeline && (
          <Col xs={kpiXs} xl={kpiXl}>
            <StatCard
              label="Applicants to live roles"
              value={total((vacancy) => vacancy.counts.all)}
              icon={TeamOutlined}
            />
          </Col>
        )}
        {canSeePipeline && (
          <Col xs={kpiXs} xl={kpiXl}>
            <StatCard
              label="Waiting for your review"
              value={total((vacancy) => needReview(vacancy.counts))}
              icon={AuditOutlined}
            />
          </Col>
        )}
        {/* From GET /team, which needs team.view. */}
        {canSeeTeam && (
          <Col xs={kpiXs} xl={kpiXl}>
            <StatCard
              label="Pending invites"
              value={teamLoading ? '—' : String(pendingInvites.length)}
              icon={MailOutlined}
            />
          </Col>
        )}
      </Row>

      {/* A member who sees only their own vacancies would otherwise get a
          near-empty page with no hint of where their work is. */}
      {!canSeePipeline && (
        <Row gutter={[24, 24]} className="mt-6">
          <Col xs={24}>
            <Card title="Your work here" subtitle="What your role covers in this workspace">
              <Typography.Paragraph className="mb-0">
                Your role works on particular vacancies rather than the whole company&rsquo;s hiring, so
                there are no company-wide figures here.
                {canSeeJobs && (
                  <>
                    {' '}
                    Open <Link to="/dashboard/jobs">Job Vacancies</Link> to see the ones you&rsquo;re on.
                  </>
                )}
              </Typography.Paragraph>
            </Card>
          </Col>
        </Row>
      )}

      {canSeePipeline && (
        <Row gutter={[24, 24]} className="mt-6">
          <Col xs={24}>
            <Card
              title="Applicants to review"
              subtitle="Live roles with people waiting for a decision"
              action={
                <Link to="/dashboard/applicants" className="font-semibold">
                  All applicants
                </Link>
              }
            >
              <ReviewList vacancies={vacancies} />
            </Card>
          </Col>
        </Row>
      )}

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

/** The live roles with applicants waiting for a decision, the longest queue first. */
function ReviewList({ vacancies }: Readonly<{ vacancies: ApplicantVacancy[] | 'failed' | null }>) {
  if (vacancies === null) {
    return <RowsSkeleton rows={3} label="Loading applicants…" />;
  }
  if (vacancies === 'failed') {
    return <Alert tone="error">We couldn&rsquo;t load your applicants. Reload the page to try again.</Alert>;
  }
  const waiting = vacancies
    .filter((vacancy) => needReview(vacancy.counts) > 0)
    .sort((a, b) => needReview(b.counts) - needReview(a.counts))
    .slice(0, REVIEW_ROWS);
  if (waiting.length === 0) {
    return (
      <EmptyState
        icon={CheckCircleOutlined}
        title="Nobody is waiting"
        description="Applicants who need a person to decide appear here."
      />
    );
  }
  return (
    <ul className="m-0 list-none divide-y divide-slate-100 p-0">
      {waiting.map((vacancy) => (
        <li key={vacancy.id} className="flex items-center justify-between gap-4 py-3">
          <Link
            to={`/dashboard/applicants/${vacancy.id}?band=${vacancy.counts.pending > 0 ? 'pending' : 'manual'}`}
            className="min-w-0 truncate font-semibold"
          >
            {vacancy.title}
          </Link>
          <span className="shrink-0 text-small tabular-nums text-slate-600">
            {needReview(vacancy.counts)} to review
          </span>
        </li>
      ))}
    </ul>
  );
}
