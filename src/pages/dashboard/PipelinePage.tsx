import { ApartmentOutlined, CalendarOutlined, EnvironmentOutlined, TeamOutlined } from '@ant-design/icons';
import { Card } from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { applicantsApi } from '../../api/applicants';
import type { ApplicantVacancy } from '../../api/types';
import { useCan } from '../../auth/useCan';
import { EmptyState } from '../../components/dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../../components/dashboard/ErrorState';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { JobPicker } from '../../components/pipeline/JobPicker';
import { PipelineBoard } from '../../components/pipeline/PipelineBoard';
import { describeApplicantError } from '../../dashboard/applicantErrors';
import { space } from '../../theme/tokens';
import { formatDate } from '../../utils/format';

/** The search parameter that names the job on the board, so a reload or a shared link keeps it. */
export const JOB_PARAM = 'jobId';

type JobsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; live: ApplicantVacancy[]; closed: ApplicantVacancy[] };

/** The jobs a board can be shown for: live ones first, then closed ones still interviewing. */
function usePipelineJobs() {
  const [state, setState] = useState<JobsState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      applicantsApi.vacancies('published', controller.signal),
      applicantsApi.vacancies('closed', controller.signal),
    ])
      .then(([live, closed]) => setState({ status: 'ready', live, closed }))
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', message: describeApplicantError(err).message });
      });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  return { state, retry };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The chosen job in one line under the page title: where it is, when it closes, who applied. */
function JobFacts({ job, live }: Readonly<{ job: ApplicantVacancy; live: boolean }>) {
  const facts = [
    job.department || job.location
      ? { icon: EnvironmentOutlined, text: [job.department, job.location].filter(Boolean).join(' · ') }
      : null,
    live && job.applicationDeadline
      ? { icon: CalendarOutlined, text: `Closes ${formatDate(job.applicationDeadline)}` }
      : !live
        ? { icon: CalendarOutlined, text: 'Closed to new applications' }
        : null,
    {
      icon: TeamOutlined,
      text: plural(job.counts.all, 'applicant', 'applicants'),
    },
  ].filter((fact): fact is { icon: typeof TeamOutlined; text: string } => fact !== null);

  return (
    <ul className="m-0 flex list-none flex-wrap items-center gap-x-5 gap-y-1.5 p-0 text-small text-slate-300" data-testid="job-facts">
      <li className="inline-flex items-center gap-1.5">
        <span aria-hidden className={`inline-block size-2 rounded-pill ${live ? 'bg-success' : 'bg-slate-400'}`} />
        <span className="font-medium text-white">{live ? 'Live' : 'Closed'}</span>
      </li>
      {facts.map(({ icon: Icon, text }) => (
        <li key={text} className="inline-flex items-center gap-1.5">
          <Icon aria-hidden className="text-[13px] text-slate-400" />
          {text}
        </li>
      ))}
    </ul>
  );
}

/**
 * The recruitment pipeline: one job's live board, chosen at the top.
 *
 * <p>The chosen job lives in the address (`?jobId=`), so a reload, Back and a
 * shared link all show the same board. With no job in the address the first
 * live one is picked, replacing the entry rather than adding one.</p>
 */
export function PipelinePage() {
  const allow = useCan();
  const [params, setParams] = useSearchParams();
  const jobId = params.get(JOB_PARAM) ?? '';
  const { state, retry } = usePipelineJobs();

  const jobs = useMemo(
    () => (state.status === 'ready' ? [...state.live, ...state.closed] : []),
    [state],
  );

  // No job chosen yet: show the first one, without a Back step to an empty page.
  useEffect(() => {
    if (!jobId && jobs.length > 0) {
      const next = new URLSearchParams(params);
      next.set(JOB_PARAM, jobs[0].id);
      setParams(next, { replace: true });
    }
  }, [jobId, jobs, params, setParams]);

  function choose(id: string) {
    // A new job starts clean: no candidate panel from the last one.
    setParams(new URLSearchParams({ [JOB_PARAM]: id }));
  }

  const known = jobs.some((job) => job.id === jobId);

  const picker =
    state.status === 'ready' && jobs.length > 0 ? (
      <JobPicker live={state.live} closed={state.closed} value={known ? jobId : undefined} onChange={choose} />
    ) : null;

  const chosen = jobs.find((job) => job.id === jobId);
  const chosenLive = state.status === 'ready' && state.live.some((job) => job.id === jobId);

  let body;
  if (state.status === 'error') {
    body = <ErrorState title="We couldn't load your jobs" description={state.message} onRetry={retry} />;
  } else if (state.status === 'ready' && jobs.length === 0 && !jobId) {
    body = (
      <EmptyState
        icon={ApartmentOutlined}
        title="No live jobs yet"
        description="Publish a vacancy and its candidates appear here, stage by stage."
        action={allow('jobs.manage') ? <Link to="/dashboard/jobs/new">Create a vacancy</Link> : undefined}
      />
    );
  } else if (jobId) {
    body = <PipelineBoard key={jobId} jobId={jobId} jobTitle={chosen?.title} />;
  } else {
    body = <RowsSkeleton rows={4} label="Loading your jobs…" />;
  }

  return (
    <>
      <PageHeader
        title="Pipeline"
        subtitle="See where every candidate is in the job's hiring pipeline."
        meta={chosen ? <JobFacts job={chosen} live={chosenLive} /> : undefined}
      >
        {picker}
      </PageHeader>
      <Card styles={{ body: { padding: space[3] } }}>{body}</Card>
    </>
  );
}
