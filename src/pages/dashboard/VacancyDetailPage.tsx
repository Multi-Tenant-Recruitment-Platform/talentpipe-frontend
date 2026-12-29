import { ArrowLeftOutlined, EyeInvisibleOutlined, SolutionOutlined } from '@ant-design/icons';
import { Card, Tabs, Tag, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useCan } from '../../auth/useCan';
import { EmptyState } from '../../components/dashboard/EmptyState';
import { bannerActions, pageBanner } from '../../components/dashboard/PageHeader';
import { HeroBackdrop } from '../../components/jobs/HeroBand';
import { HiringTeamCard } from '../../components/jobs/HiringTeamCard';
import { IdealMatchingCard } from '../../components/jobs/IdealMatchingCard';
import { InterviewPanelsCard } from '../../components/jobs/InterviewPanelsCard';
import { JobPipelinePanel } from '../../components/jobs/JobPipelinePanel';
import { ErrorState, RowsSkeleton } from '../../components/dashboard/ErrorState';
import { useVacancyLifecycle } from '../../components/jobs/useVacancyLifecycle';
import { SuggestedCandidatesCard } from '../../components/jobs/SuggestedCandidatesCard';
import { VacancyActions } from '../../components/jobs/VacancyActions';
import { VacancyDetailsBody } from '../../components/jobs/VacancyDetailsBody';
import { VacancyFeaturesCard } from '../../components/jobs/VacancyFeaturesCard';
import { VacancyLifecycleCard } from '../../components/jobs/VacancyLifecycleCard';
import { VacancyNotice, type VacancyNoticeValue } from '../../components/jobs/VacancyNotice';
import { VacancyStatusTag } from '../../components/jobs/VacancyStatusTag';
import { PipelineBoard } from '../../components/pipeline/PipelineBoard';
import { Alert } from '../../components/ui/Alert';
import {
  deadlineSignal,
  employmentTypeLabel,
  joinLabels,
  publishBlockers,
  todayIso,
  workplaceTypeLabel,
  type VacancyAction,
} from '../../dashboard/jobVacancy';
import { useJobVacancy } from '../../dashboard/useJobVacancies';
import { space } from '../../theme/tokens';
import { formatDate } from '../../utils/format';

const NOTICE_ID = 'vacancy-detail-notice';

/** The search parameter that names the open tab, so a reload or a shared link keeps it. */
export const TAB_PARAM = 'tab';
const PIPELINE_TAB = 'pipeline';

/**
 * One vacancy, read back in full, with everything that can be done to it.
 *
 * <p>A page rather than the drawer it replaces: a vacancy now has a life —
 * published, closed, archived — and actions that change it, and a page has a
 * URL that can be shared, reloaded and returned to with Back. Its applicants
 * have their own place — Applicants in the sidebar — reached from here too.</p>
 *
 * <p>A live or closed vacancy also has a Pipeline tab — its live board — for
 * anyone who may see the pipeline. The tab is in the address (`?tab=pipeline`),
 * so a reload stays on it.</p>
 */
export function VacancyDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const allow = useCan();
  const canManage = allow('jobs.manage');
  const canPublish = allow('jobs.publish');
  const { vacancy, loading, error, notFound, refresh, replace } = useJobVacancy(id);
  const [params, setParams] = useSearchParams();

  const state = location.state as { notice?: VacancyNoticeValue; listSearch?: string } | null;
  const [notice, setNotice] = useState<VacancyNoticeValue | null>(state?.notice ?? null);
  // Kept from the list's link, so Back returns to the same filtered view.
  const [listSearch] = useState(state?.listSearch ?? '');
  const noticeRef = useRef<HTMLDivElement>(null);

  // A notice handed over by the page before is shown once, then cleared from
  // history — otherwise a reload would announce the same save a second time.
  useEffect(() => {
    if (state?.notice) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: { listSearch: state.listSearch } });
    }
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (notice) {
      noticeRef.current?.focus();
    }
  }, [notice]);

  const lifecycle = useVacancyLifecycle({
    onChanged: (updated) => replace(updated),
    onNotice: setNotice,
    onStale: () => void refresh(),
    fallbackFocusId: NOTICE_ID,
  });

  const backTo = `/dashboard/jobs${listSearch}`;
  const backLink = (
    <Link
      to={backTo}
      className="mb-4 inline-flex items-center gap-1.5 text-small font-medium text-slate-600 no-underline hover:text-primary-700"
    >
      <ArrowLeftOutlined aria-hidden className="text-[16px]" />
      Back to vacancies
    </Link>
  );

  if (loading) {
    return (
      <section>
        {backLink}
        <Card className="mt-4">
          <RowsSkeleton rows={5} label="Loading vacancy…" />
        </Card>
      </section>
    );
  }

  if (notFound || error || !vacancy) {
    return (
      <section>
        {backLink}
        <Card className="mt-4">
          {notFound ? (
            <EmptyState
              icon={SolutionOutlined}
              title="This vacancy doesn't exist or was removed"
              description="It may have been deleted, or it belongs to another workspace."
              action={
                <Link to={backTo} className="tp-cta-link">
                  Back to vacancies
                </Link>
              }
            />
          ) : (
            <ErrorState
              title="We couldn't load this vacancy"
              description={error ?? 'Try again in a moment.'}
              onRetry={() => void refresh()}
            />
          )}
        </Card>
      </section>
    );
  }

  function onAction(action: VacancyAction) {
    if (!vacancy) {
      return;
    }
    switch (action) {
      case 'view':
        return;
      case 'edit':
        navigate(`/dashboard/jobs/${vacancy.id}/edit`);
        return;
      case 'duplicate':
        navigate(`/dashboard/jobs/new?from=${encodeURIComponent(vacancy.id)}`);
        return;
      default:
        lifecycle.request(action, vacancy);
    }
  }

  const meta = [
    vacancy.department,
    vacancy.location,
    workplaceTypeLabel(vacancy.workplaceType),
    employmentTypeLabel(vacancy.employmentType),
  ].filter(Boolean);
  const signal = deadlineSignal(vacancy);
  const blockers = vacancy.status === 'DRAFT' ? publishBlockers(vacancy) : [];
  // Drafts have no candidates yet; the board is for anyone who may see the pipeline.
  const showPipelineTab = vacancy.status !== 'DRAFT' && allow('pipeline.view');
  const activeTab = showPipelineTab && params.get(TAB_PARAM) === PIPELINE_TAB ? PIPELINE_TAB : 'overview';

  const overview = (
    <>
      <JobPipelinePanel key={vacancy.id} vacancy={vacancy} />

      <div className="grid items-start gap-6 *:min-w-0 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card styles={{ body: { padding: space[3] } }}>
          <VacancyDetailsBody vacancy={vacancy} />
        </Card>
        {/* On a narrow screen the lifecycle comes first: it says what state the
            vacancy is in before the reader commits to scrolling its whole advert. */}
        <aside
          aria-label="About this vacancy"
          className="-order-1 flex flex-col gap-5 lg:order-none"
        >
          <VacancyLifecycleCard vacancy={vacancy} />
          <HiringTeamCard vacancy={vacancy} />
          <InterviewPanelsCard vacancy={vacancy} />
          <IdealMatchingCard vacancy={vacancy} />
          <VacancyFeaturesCard vacancy={vacancy} onChanged={replace} />
          {vacancy.status === 'PUBLISHED' && vacancy.candidateMatchingEnabled && (
            <SuggestedCandidatesCard key={vacancy.id} vacancy={vacancy} />
          )}
        </aside>
      </div>
    </>
  );

  // Live but past its deadline: the server already refuses new applications,
  // and the recruiter should hear it in words, not only from an amber tag.
  const deadlinePassed =
    vacancy.status === 'PUBLISHED' && !!vacancy.applicationDeadline && vacancy.applicationDeadline < todayIso();

  return (
    <section>
      {/* The same banner every workspace page opens with, carrying the way
          back as well, as a job's own page does on the public board. */}
      <header className={pageBanner}>
        <HeroBackdrop />
        <Link
          to={backTo}
          className="group mb-5 inline-flex items-center gap-1.5 text-small font-medium text-slate-300 no-underline hover:text-white"
        >
          <ArrowLeftOutlined
            aria-hidden
            className="text-[14px] transition-transform duration-(--tp-motion-base) group-hover:-translate-x-0.5"
          />
          Back to vacancies
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <Typography.Title level={1} className="m-0 text-heading tracking-heading text-white">
                {vacancy.title || 'Untitled vacancy'}
              </Typography.Title>
              <VacancyStatusTag value={vacancy.status} />
              {vacancy.blindModeEnabled && (
                <Tag color="purple" icon={<EyeInvisibleOutlined aria-hidden />}>Blind Mode</Tag>
              )}
            </div>
            {meta.length > 0 && <p className="m-0 mt-1 truncate text-small text-slate-300">{meta.join(' · ')}</p>}
            {vacancy.publishedAt && (
              <p className="m-0 mt-1 text-small tabular-nums text-slate-300">
                Posted <time dateTime={vacancy.publishedAt}>{formatDate(vacancy.publishedAt)}</time>
                {' · '}
                <Link
                  to={`/dashboard/applicants/${encodeURIComponent(vacancy.id)}`}
                  className="font-medium text-white underline-offset-2 hover:underline"
                >
                  View applicants
                </Link>
              </p>
            )}
            {vacancy.applicationDeadline && (
              <p className="tp-vacancy-detail-deadline m-0 mt-1 text-small tabular-nums text-slate-300">
                Applications close{' '}
                <time dateTime={vacancy.applicationDeadline}>{formatDate(vacancy.applicationDeadline)}</time>
                {signal && (
                  <span className="tp-deadline-signal" data-tone={signal.tone}>
                    {signal.label}
                  </span>
                )}
              </p>
            )}
          </div>

          {(canManage || canPublish) && (
            <div className={bannerActions}>
              <VacancyActions
                vacancy={vacancy}
                context="detail"
                busy={lifecycle.busyId === vacancy.id}
                onAction={onAction}
              />
            </div>
          )}
        </div>
      </header>

      {notice && (
        <VacancyNotice
          ref={noticeRef}
          id={NOTICE_ID}
          notice={notice}
          onDismiss={() => setNotice(null)}
          onShowArchived={() => navigate('/dashboard/jobs?status=archived')}
        />
      )}

      {deadlinePassed && (
        <Alert tone="warning" className="mb-6">
          The application deadline has passed, so this vacancy no longer accepts applications.
          {canManage && ' Close it, or move the deadline to reopen applications.'}
        </Alert>
      )}

      {blockers.length > 0 && canManage && (
        <Alert tone="info" className="mb-6">
          This draft needs a little more before it can be published:{' '}
          {blockers.map((blocker, i) => (
            <span key={blocker.section.id}>
              {i > 0 && (i === blockers.length - 1 ? ' and ' : ', ')}
              <Link to={`/dashboard/jobs/${vacancy.id}/edit#${blocker.section.id}`}>
                {blocker.section.title}
              </Link>{' '}
              ({joinLabels(blocker.fields).toLowerCase()})
            </span>
          ))}
          .
        </Alert>
      )}

      {showPipelineTab ? (
        <Tabs
          activeKey={activeTab}
          onChange={(key) => {
            const next = new URLSearchParams(params);
            if (key === PIPELINE_TAB) next.set(TAB_PARAM, PIPELINE_TAB);
            else next.delete(TAB_PARAM);
            // A tab change is not a step Back should undo one at a time.
            setParams(next, { replace: true });
          }}
          items={[
            { key: 'overview', label: 'Overview', children: overview },
            {
              key: PIPELINE_TAB,
              label: 'Pipeline',
              children: (
                <Card styles={{ body: { padding: space[3] } }}>
                  <PipelineBoard jobId={vacancy.id} />
                </Card>
              ),
            },
          ]}
        />
      ) : (
        overview
      )}

      {lifecycle.dialogs}
    </section>
  );
}
