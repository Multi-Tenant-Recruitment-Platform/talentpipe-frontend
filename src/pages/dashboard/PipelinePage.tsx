import { ApartmentOutlined } from '@ant-design/icons';
import { Card, Select } from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { applicantsApi } from '../../api/applicants';
import type { ApplicantVacancy } from '../../api/types';
import { useCan } from '../../auth/useCan';
import { EmptyState } from '../../components/dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../../components/dashboard/ErrorState';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { PipelineBoard } from '../../components/pipeline/PipelineBoard';
import { describeApplicantError } from '../../dashboard/applicantErrors';
import { space } from '../../theme/tokens';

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

function optionLabel(job: ApplicantVacancy): string {
  const people = job.counts.all === 1 ? '1 applicant' : `${job.counts.all} applicants`;
  return `${job.title || 'Untitled vacancy'} · ${people}`;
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
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-caption font-semibold uppercase tracking-caps text-slate-300">Job</span>
        <Select
          aria-label="Job"
          className="w-80 max-w-full"
          showSearch={{ optionFilterProp: 'label' }}
          value={known ? jobId : undefined}
          placeholder="Choose a job"
          onChange={choose}
          options={[
            ...(state.live.length > 0
              ? [{ label: 'Live', options: state.live.map((job) => ({ value: job.id, label: optionLabel(job) })) }]
              : []),
            ...(state.closed.length > 0
              ? [{ label: 'Closed', options: state.closed.map((job) => ({ value: job.id, label: optionLabel(job) })) }]
              : []),
          ]}
        />
      </label>
    ) : null;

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
    body = <PipelineBoard key={jobId} jobId={jobId} jobTitle={jobs.find((job) => job.id === jobId)?.title} />;
  } else {
    body = <RowsSkeleton rows={4} label="Loading your jobs…" />;
  }

  return (
    <>
      <PageHeader title="Pipeline" subtitle="See where every candidate is, and move them to the next stage.">
        {picker}
      </PageHeader>
      <Card styles={{ body: { padding: space[3] } }}>{body}</Card>
    </>
  );
}
